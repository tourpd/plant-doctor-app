// app/api/v2/remind/cron/route.ts
// 매일 아침 7시(한국) Vercel이 부른다. 그날 알림을 휴대폰으로 보낸다.
import { NextResponse } from "next/server";
import { pushReady, sendDue } from "../../../../v2/lib/reminders";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (!pushReady()) return NextResponse.json({ ok: false, code: "no-key" });
  return NextResponse.json({ ok: true, ...(await sendDue()) });
}
