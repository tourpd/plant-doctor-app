// app/v2/lib/reminders.ts  (서버에서만 쓴다)
// 알림 예약을 저장소(Firebase)에 두고, 매일 아침 그날 것을 휴대폰으로 보낸다.
import webpush from "web-push";

const COL = "pd2_reminders";

export type Reminder = {
  id: string;
  date: string; // YYYY-MM-DD (한국 날짜)
  title: string;
  body: string;
  subscription: webpush.PushSubscription;
  sent?: boolean;
};

export const pushReady = (): boolean =>
  !!(process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY);

async function db() {
  const admin = (await import("firebase-admin")).default;
  await import("../../../lib/firebaseAdmin");
  return admin.firestore();
}

const clean = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, n) : "");

export function parseReminder(x: unknown): Reminder | null {
  const o = (x ?? {}) as Record<string, unknown>;
  const sub = o.subscription as webpush.PushSubscription | undefined;
  const id = clean(o.id, 60).replace(/[\/.#$\[\]]/g, "");
  const date = clean(o.date, 10);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) return null;
  return { id, date, title: clean(o.title, 60) || "포토닥터 농사일지", body: clean(o.body, 160), subscription: sub };
}

export async function saveReminder(r: Reminder): Promise<void> {
  await (await db()).collection(COL).doc(r.id).set({ ...r, sent: false, createdAt: Date.now() });
}

export async function deleteReminder(id: string): Promise<void> {
  await (await db()).collection(COL).doc(id.replace(/[\/.#$\[\]]/g, "").slice(0, 60)).delete();
}

const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/** 오늘(또는 지난) 예약을 보낸다. 받을 수 없는 휴대폰(앱 지움 등)은 지운다 */
export async function sendDue(): Promise<{ sent: number; failed: number }> {
  webpush.setVapidDetails("mailto:tourpd@naver.com", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const d = await db();
  const snap = await d.collection(COL).where("date", "<=", todayKst()).limit(1000).get();
  let sent = 0;
  let failed = 0;
  for (const doc of snap.docs) {
    const r = doc.data() as Reminder;
    if (r.sent) continue;
    try {
      await webpush.sendNotification(r.subscription, JSON.stringify({ title: r.title, body: r.body, tag: r.id, url: "/v2" }));
      await doc.ref.delete(); // 보낸 것은 지운다
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) await doc.ref.delete();
      failed++;
    }
  }
  return { sent, failed };
}
