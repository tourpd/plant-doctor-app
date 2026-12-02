// app/api/v2/remind/route.ts
// 휴대폰 알림 예약 (POST: 예약, DELETE: 취소)
import { NextResponse } from "next/server";
import { deleteReminder, parseReminder, pushReady, saveReminder } from "../../../v2/lib/reminders";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!pushReady()) return NextResponse.json({ ok: false, code: "no-key" }, { status: 503 });
  const r = parseReminder(await req.json().catch(() => null));
  if (!r) return NextResponse.json({ ok: false, code: "bad" }, { status: 400 });
  try {
    await saveReminder(r);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, code: "store" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!pushReady() || !id) return NextResponse.json({ ok: false });
  await deleteReminder(id).catch(() => undefined);
  return NextResponse.json({ ok: true });
}

/** 점검용: 알림에 필요한 열쇠가 다 있는지 (값은 보이지 않는다) */
export async function GET() {
  // 공개 열쇠는 원래 공개용이라 휴대폰에 내려 준다 (비밀 열쇠는 절대 내려 주지 않는다)
  return NextResponse.json({
    publicKey: process.env.VAPID_PUBLIC_KEY ?? null,
    vapidPublic: !!process.env.VAPID_PUBLIC_KEY,
    vapidPrivate: !!process.env.VAPID_PRIVATE_KEY,
    firebase: !!(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY),
  });
}
