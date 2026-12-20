// app/v2/lib/learned.ts  (서버에서만 쓴다)
// 비료·영양제·농자재는 나라 등록 자료에 사용법이 없다. 그래서
//  1) 농민이 찾았는데 결과가 없던 이름을 장부에 모으고 (pd2_misses)
//  2) 뒷면 라벨을 한 번 읽은 제품은 기억해 두었다가 (pd2_labels) 다음부터 이름·앞면만으로 알려 준다.
// 농약(살충·살균·제초)은 기억하지 않는다 — 농약은 나라 등록 자료만 쓴다.
// 저장소(Firebase)가 없거나 고장 나도 처방은 그대로 돌아가야 하므로 모든 실패는 조용히 넘긴다.
import { matchUseIndex } from "./logic";
import type { OfficialProduct, OfficialUse } from "./official";

const MISSES = "pd2_misses";
const LABELS = "pd2_labels";
const PESTICIDE = /살충|살균|제초|농약|살비|살선충/;

export const normName = (v: string): string =>
  v.replace(/\s+/g, "").replace(/[\/.#$\[\]]/g, "").toLowerCase().slice(0, 40);

async function db() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_PRIVATE_KEY) return null;
  try {
    const admin = (await import("firebase-admin")).default;
    await import("../../../lib/firebaseAdmin");
    return admin.firestore();
  } catch {
    return null;
  }
}

/** 결과가 없던 이름을 장부에 적는다 (몇 번 찾았는지) */
export async function logMiss(rawName: string, crop = ""): Promise<void> {
  const key = normName(rawName);
  if (key.length < 2) return;
  try {
    const d = await db();
    if (!d) return;
    const admin = (await import("firebase-admin")).default;
    await d.collection(MISSES).doc(key).set(
      {
        name: rawName.trim().slice(0, 40),
        count: admin.firestore.FieldValue.increment(1),
        lastAt: Date.now(),
        ...(crop ? { lastCrop: crop.slice(0, 20) } : {}),
      },
      { merge: true }
    );
  } catch {
    /* 장부는 없어도 된다 */
  }
}

type LabelLike = {
  readable?: boolean;
  product_name?: string | null;
  maker?: string | null;
  category?: string | null;
  ingredient?: string | null;
  summary?: { where?: string | null; how_much?: string | null; when?: string | null; caution?: string | null } | null;
  uses?: Partial<OfficialUse>[] | null;
};

const str = (v: unknown, n: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) && v > 0 ? v : null);

/** 뒷면까지 읽은 비료·영양제·농자재 라벨을 기억한다. 사용법 숫자가 하나도 없으면 기억하지 않는다 */
export async function saveLearned(label: LabelLike): Promise<boolean> {
  const name = str(label.product_name, 40);
  const category = str(label.category, 20) ?? "기타";
  if (!name || label.readable === false || PESTICIDE.test(category)) return false;
  const uses = (Array.isArray(label.uses) ? label.uses : []).slice(0, 30).map((u) => ({
    crop: str(u.crop, 30) ?? "모든 작물",
    target: str(u.target, 60),
    dilution: str(u.dilution, 30),
    dilution_x: num(u.dilution_x),
    per_10a_amount: num(u.per_10a_amount),
    per_10a_unit: str(u.per_10a_unit, 6),
    spray_l_per_10a: num(u.spray_l_per_10a),
    timing: str(u.timing, 120),
    max_count: num(u.max_count),
    phi_days: num(u.phi_days),
  }));
  const howMuch = str(label.summary?.how_much, 120);
  const hasDose = uses.some((u) => u.dilution_x !== null || u.per_10a_amount !== null || u.dilution !== null);
  if (!hasDose && !howMuch) return false;
  const key = normName(name);
  if (key.length < 2) return false;
  try {
    const d = await db();
    if (!d) return false;
    const ref = d.collection(LABELS).doc(key);
    const old = (await ref.get()).data() as { verified?: boolean; uses?: unknown[]; seen?: number } | undefined;
    // 사람이 확인한 것은 덮어쓰지 않는다. 확인 전이면 사용 줄이 더 많은 쪽을 남긴다
    const seen = (old?.seen ?? 0) + 1;
    if (old?.verified || (old?.uses && old.uses.length > uses.length)) {
      await ref.set({ seen, lastAt: Date.now() }, { merge: true });
      return true;
    }
    await ref.set({
      name,
      maker: str(label.maker, 40),
      category,
      ingredient: str(label.ingredient, 120),
      how_much: howMuch,
      when: str(label.summary?.when, 160),
      caution: str(label.summary?.caution, 200),
      uses,
      verified: false,
      seen,
      lastAt: Date.now(),
    });
    // 이제 자료가 생겼으니 '못 찾은 이름'에서는 뺀다
    await d.collection(MISSES).doc(key).delete().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

/** 기억해 둔 라벨을 이름(띄어쓰기 무시, 완전히 같은 이름만)으로 찾는다 */
export async function findLearned(rawName: string, crop = ""): Promise<OfficialProduct[]> {
  const key = normName(rawName);
  if (key.length < 2) return [];
  try {
    const d = await db();
    if (!d) return [];
    const v = (await d.collection(LABELS).doc(key).get()).data() as
      | {
          name: string;
          maker: string | null;
          category: string;
          ingredient: string | null;
          how_much: string | null;
          when: string | null;
          caution: string | null;
          uses: OfficialUse[];
          verified?: boolean;
        }
      | undefined;
    if (!v || PESTICIDE.test(v.category ?? "")) return [];
    const all = Array.isArray(v.uses) ? v.uses : [];
    const mine = crop ? all.filter((u) => matchUseIndex([u], crop) === 0 || /모든|전작물|전 작물|각종/.test(u.crop)) : [];
    const uses = [...mine, ...all.filter((u) => !mine.includes(u))];
    const m0 = mine[0] ?? (all.length === 1 ? all[0] : undefined);
    const crops = Array.from(new Set(all.map((u) => u.crop)));
    return [
      {
        readable: true,
        need_more: null,
        source: "official",
        source_label: `라벨에서 읽은 내용 (${v.verified ? "확인됨" : "확인 전 — 내 제품 라벨과 같은지 꼭 보세요"})`,
        variant: v.maker ?? "",
        product_name: v.name,
        maker: v.maker,
        category: v.category,
        ingredient: v.ingredient,
        moa_code: null,
        summary: {
          where: crops.length > 0 ? `라벨의 사용 작물: ${crops.slice(0, 8).join(", ")}` : null,
          how_much: m0?.dilution ? `물에 ${m0.dilution}로 타서` : m0?.per_10a_amount ? `10a(약 300평)에 ${m0.per_10a_amount}${m0.per_10a_unit ?? ""}` : v.how_much,
          when: m0?.timing ?? v.when,
          caution: v.caution,
        },
        uses,
        my_use_index: mine.length > 0 ? 0 : null,
      },
    ];
  } catch {
    return [];
  }
}

/** 관리자용: 많이 찾았는데 없던 이름, 기억해 둔 라벨 */
export async function listLearned(kind: "misses" | "labels"): Promise<Record<string, unknown>[]> {
  const d = await db();
  if (!d) return [];
  const snap =
    kind === "misses"
      ? await d.collection(MISSES).orderBy("count", "desc").limit(100).get()
      : await d.collection(LABELS).orderBy("lastAt", "desc").limit(100).get();
  return snap.docs.map((x) => ({ id: x.id, ...x.data() }));
}

export async function setVerified(rawName: string, verified: boolean): Promise<boolean> {
  const d = await db();
  if (!d) return false;
  const ref = d.collection(LABELS).doc(normName(rawName));
  if (!(await ref.get()).exists) return false;
  await ref.set({ verified }, { merge: true });
  return true;
}

/** 관리자용: 잘못 읽힌 라벨·시험 자료를 지운다 */
export async function removeLearned(rawName: string): Promise<boolean> {
  const d = await db();
  if (!d) return false;
  await d.collection(LABELS).doc(normName(rawName)).delete();
  await d.collection(MISSES).doc(normName(rawName)).delete();
  return true;
}
