// app/v2/lib/watch.ts  (서버에서만 쓴다)
// 가입한 농민의 밭을 서버가 대신 지켜본다. 새 위성 사진에서 활력이 뚝 떨어졌거나
// 밭 한쪽이 유난히 약하면, 농민이 앱을 열지 않아도 휴대폰 알림으로 먼저 알려 준다.
import webpush from "web-push";
import { db, type Farmer, type ServerField, type Watch } from "./farmers";
import { fieldSatellite } from "./satellite";
import { isColdSeason, weakSpot } from "./satAdvice";

const COL = "pd2_farmers";
type Spot = { lat: number; lon: number; ring?: number[][] };

/** 위성으로 볼 수 있는 밭인지: 농사(텃밭·베란다 제외), 노지, 지도에서 고른 자리가 있는 밭 */
export function watchable(f: ServerField): Spot | null {
  const mode = (f.mode as string | undefined) ?? "농사";
  if (mode !== "농사") return null;
  const type = f.type as string | undefined;
  if (type === "시설하우스" || type === "스마트팜") return null; // 지붕에 가려 위성으로는 안 보인다
  const s = f.spot as Spot | undefined;
  if (!s || !(s.lat >= 32 && s.lat <= 39.5 && s.lon >= 124 && s.lon <= 132)) return null;
  return { lat: s.lat, lon: s.lon, ring: Array.isArray(s.ring) && s.ring.length >= 3 ? s.ring : undefined };
}

export type Finding = { date: string; ndvi: number; alert: { title: string; body: string } | null };

/** 밭 한 곳을 보고, 알릴 일이 있으면 알림 글을 만든다 */
export async function checkField(f: ServerField, prev: Watch | undefined): Promise<Finding | null> {
  const spot = watchable(f);
  if (!spot) return null;
  const r = await fieldSatellite(spot.lat, spot.lon, typeof f.area === "number" ? f.area : undefined, spot.ring, 40);
  const clear = r.series.filter((p) => p.ndvi !== null && p.clear >= 0.6);
  const last = clear[clear.length - 1];
  if (!last || last.ndvi === null) return null;
  const finding: Finding = { date: last.date, ndvi: last.ndvi, alert: null };
  if (prev && prev.date >= last.date) return finding; // 새 사진이 아니면 알리지 않는다
  const before = prev ? prev.ndvi : clear.length >= 2 ? (clear[clear.length - 2].ndvi as number) : null;
  const md = `${Number(last.date.slice(5, 7))}월 ${Number(last.date.slice(8, 10))}일`;
  const name = f.name;
  if (before !== null && before >= 0.3) {
    const drop = (before - last.ndvi) / before;
    // 늦가을·겨울에는 잎이 자연스럽게 주니 더 크게 떨어졌을 때만 알린다
    if (drop >= (isColdSeason(last.date) ? 0.35 : 0.2)) {
      finding.alert = {
        title: `${name}: 작물 활력이 뚝 떨어졌어요`,
        body: `${md} 위성 사진에서 지난번보다 ${Math.round(drop * 100)}% 낮아졌습니다. 밭을 한번 둘러보고, 이상한 잎이 있으면 찍어 주세요.`,
      };
      return finding;
    }
  }
  if (!isColdSeason(last.date) && r.image && r.image.date === last.date) {
    const w = weakSpot(r.image);
    if (w && w.share >= 0.25) {
      finding.alert = {
        title: `${name}: 밭 ${w.side}쪽이 유난히 약해 보여요`,
        body: `${md} 위성 사진 기준입니다. 그쪽 작물을 가까이 찍어 주시면 무슨 병인지 봐 드릴게요.`,
      };
    }
  }
  return finding;
}

/** 시간이 되는 만큼 밭을 돌아본다. 오래 안 본 농민부터 */
export async function runWatch(budgetMs = 45000): Promise<{ farmers: number; fields: number; alerts: number; failed: number }> {
  const t0 = Date.now();
  const pushOn = !!(process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY);
  if (pushOn) webpush.setVapidDetails("mailto:tourpd@naver.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const d = await db();
  const snap = await d.collection(COL).orderBy("watchedAt", "asc").limit(200).get().catch(() => null);
  // watchedAt 이 아직 없는 새 회원은 위 정렬에 안 잡히니 따로 더한다
  const fresh = await d.collection(COL).orderBy("createdAt", "desc").limit(200).get();
  const seen = new Set<string>();
  const docs = [...fresh.docs.filter((x) => !(x.data() as Farmer & { watchedAt?: number }).watchedAt), ...(snap?.docs ?? [])].filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
  let farmers = 0, fields = 0, alerts = 0, failed = 0;
  for (const doc of docs) {
    if (Date.now() - t0 > budgetMs) break;
    const f = doc.data() as Farmer;
    const watch: Record<string, Watch> = { ...(f.watch ?? {}) };
    let touched = false;
    for (const field of f.fields ?? []) {
      if (Date.now() - t0 > budgetMs) break;
      if (!watchable(field)) continue;
      try {
        const res = await checkField(field, watch[field.name]);
        fields++;
        if (!res) continue;
        const next: Watch = { date: res.date, ndvi: res.ndvi, checkedAt: Date.now(), ...(watch[field.name]?.alertedDate ? { alertedDate: watch[field.name].alertedDate } : {}) };
        if (res.alert && f.subscription && pushOn && next.alertedDate !== res.date) {
          try {
            await webpush.sendNotification(f.subscription, JSON.stringify({ title: res.alert.title, body: res.alert.body, tag: `watch-${field.name}`, url: "/v2" }));
            next.alertedDate = res.date;
            alerts++;
          } catch (e) {
            const code = (e as { statusCode?: number })?.statusCode;
            if (code === 404 || code === 410) await doc.ref.update({ subscription: null });
            failed++;
          }
        }
        watch[field.name] = next;
        touched = true;
      } catch (e) {
        console.error("❌ WATCH FIELD:", e);
        failed++;
      }
    }
    await doc.ref.update({ watchedAt: Date.now(), ...(touched ? { watch } : {}) });
    farmers++;
  }
  return { farmers, fields, alerts, failed };
}
