// app/v2/lib/push.ts  (브라우저)
// 다음에 줄 날, 휴대폰 알림창에 바로 뜨게 한다. 구글 달력 같은 다른 앱은 쓰지 않는다.
// 안드로이드 크롬·삼성 인터넷은 바로 된다. 아이폰은 "홈 화면에 추가"한 앱에서만 된다.

export type PushState = "ok" | "denied" | "unsupported" | "iphone-home" | "server";

const isIphone = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function b64ToBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** 알림 허락을 받고 이 휴대폰의 알림 주소를 만든다 */
async function subscribe(): Promise<PushSubscription | PushState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isIphone() && !isStandalone() ? "iphone-home" : "unsupported";
  }
  const info = await fetch("/api/v2/remind").then((r) => r.json()).catch(() => null);
  const key: string | null = info?.publicKey ?? null;
  if (!key) return "server";
  const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (perm !== "granted") return "denied";
  const reg = await navigator.serviceWorker.register("/pd-sw.js");
  await navigator.serviceWorker.ready;
  return (
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) as BufferSource }))
  );
}

/** 이 휴대폰의 알림 주소 (허락을 안 했거나 안 되는 휴대폰이면 이유) */
export async function pushAddress(): Promise<PushSubscriptionJSON | PushState> {
  try {
    const sub = await subscribe();
    return typeof sub === "string" ? sub : sub.toJSON();
  } catch {
    return "server";
  }
}

/** date(YYYY-MM-DD) 아침 7시에 알림을 맡긴다 */
export async function scheduleReminder(r: { id: string; date: string; title: string; body: string }): Promise<PushState> {
  try {
    const sub = await subscribe();
    if (typeof sub === "string") return sub;
    const res = await fetch("/api/v2/remind", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...r, subscription: sub.toJSON() }),
    });
    return res.ok ? "ok" : "server";
  } catch {
    return "server";
  }
}

export async function cancelReminder(id: string): Promise<void> {
  await fetch(`/api/v2/remind?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => undefined);
}

/** 지금 바로 시험 알림 한 번 */
export async function testPush(): Promise<PushState> {
  try {
    const sub = await subscribe();
    if (typeof sub === "string") return sub;
    const res = await fetch("/api/v2/remind/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    return res.ok ? "ok" : "server";
  } catch {
    return "server";
  }
}
