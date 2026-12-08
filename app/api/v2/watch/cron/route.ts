// 매일 아침 8시(한국) Vercel이 부른다. 가입한 농민의 밭을 위성으로 돌아보고, 이상이 있으면 알림을 보낸다.
import { NextResponse } from "next/server";
import { farmersReady } from "../../../../v2/lib/farmers";
import { runWatch } from "../../../../v2/lib/watch";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  // 위성 판정이 검증될 때까지 자동 감시·알림은 꺼 둔다 (대표님 지시 2026-12-08). WATCH_ON=1 일 때만 돈다
  if (process.env.WATCH_ON !== "1") return NextResponse.json({ ok: true, off: true });
  if (!farmersReady()) return NextResponse.json({ ok: false, code: "no-store" });
  return NextResponse.json({ ok: true, ...(await runWatch(240000)) });
}
