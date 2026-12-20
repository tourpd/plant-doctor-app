// app/api/v2/remind/test/route.ts
// "지금 시험 알림 받기": 이 휴대폰으로 바로 한 번 보낸다
import { NextResponse } from "next/server";
import webpush from "web-push";
import { parseReminder, pushReady } from "../../../../v2/lib/reminders";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!pushReady()) return NextResponse.json({ ok: false, code: "no-key" }, { status: 503 });
  const body = await req.json().catch(() => null);
  const r = parseReminder({ ...(body ?? {}), id: "test", date: "2000-01-01" });
  if (!r) return NextResponse.json({ ok: false, code: "bad" }, { status: 400 });
  webpush.setVapidDetails("mailto:tourpd@naver.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  try {
    await webpush.sendNotification(r.subscription, JSON.stringify({ title: "포토닥터 농사일지", body: "알림이 잘 옵니다 👍 줄 날 아침 7시에 이렇게 알려 드려요.", tag: "test", url: "/v2" }));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, code: "send" }, { status: 500 });
  }
}
