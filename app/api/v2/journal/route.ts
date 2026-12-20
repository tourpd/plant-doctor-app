// app/api/v2/journal/route.ts
// 영농일지 중앙 저장 — 농민 휴대폰이 보낸 기록 한 줄을 구글시트(포토닥터_영농일지_DB)에 쌓는다.
// 개인을 알아볼 수 있는 값(이름·전화번호·밭 이름)은 받지도, 넘기지도 않는다.
// 시트 웹앱 주소는 Vercel 환경변수 JOURNAL_WEBHOOK_URL로 바꿀 수 있다.
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const WEBHOOK =
  process.env.JOURNAL_WEBHOOK_URL ||
  "https://script.google.com/macros/s/AKfycbwDzqaup3vWeU9cHD-KHF1l5QIWFlC8BwmthFH3VjGOl9BN-79VX-xVcZhHN3Q6_KGBSw/exec";

const COLS = 21;
const MAX_ROWS = 40;

const txt = (v: unknown, n: number): string =>
  typeof v === "string" ? v.replace(/[\r\n\t]/g, " ").replace(/[<>]/g, "").trim().slice(0, n) : "";

const num = (v: unknown): string => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n !== 0 ? String(Math.round(n * 100) / 100) : "";
};

/** 받은 줄 하나를 시트 컬럼 순서(21칸)로 맞춘다 */
function toRow(raw: unknown): string[] | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const date = txt(r.date, 10);
  const crop = txt(r.crop, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !crop) return null;
  return [
    txt(r.at, 20),
    date,
    txt(r.region, 20),
    crop,
    txt(r.mode, 10),
    txt(r.farmType, 10),
    num(r.area),
    txt(r.kind, 12),
    txt(r.product, 40),
    txt(r.ingredient, 40),
    txt(r.moa, 12),
    txt(r.target, 30),
    txt(r.dilution, 20),
    txt(r.dose, 20),
    num(r.waterL),
    num(r.tanks),
    num(r.phiDays),
    num(r.maxCount),
    txt(r.nextDate, 10),
    txt(r.memo, 80),
    txt(r.who, 20) || "익명",
  ];
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { rows?: unknown } | null;
  const list = Array.isArray(body?.rows) ? body.rows.slice(0, MAX_ROWS) : [];
  const rows = list.map(toRow).filter((r): r is string[] => !!r && r.length === COLS);
  if (rows.length === 0) return NextResponse.json({ ok: false, code: "no-row" }, { status: 400 });

  try {
    // Apps Script 웹앱은 302로 답하고 실제 JSON은 그 주소를 한 번 더 불러야 나온다
    const r = await fetch(WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ v: 2, rows }),
      redirect: "manual",
      cache: "no-store",
    });
    if (r.status === 200) {
      const d = (await r.json().catch(() => null)) as { ok?: boolean; added?: number } | null;
      return NextResponse.json({ ok: !!d?.ok, added: d?.added ?? 0, sent: rows.length });
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      if (loc) {
        const probe = await fetch(loc, { cache: "no-store" }).catch(() => null);
        const d = probe ? ((await probe.json().catch(() => null)) as { ok?: boolean; added?: number } | null) : null;
        if (d && d.ok === false) return NextResponse.json({ ok: false, code: "sheet" }, { status: 502 });
      }
      // 302면 시트로 넘어간 것 — 기록은 들어갔다
      return NextResponse.json({ ok: true, sent: rows.length });
    }
    return NextResponse.json({ ok: false, code: `http-${r.status}` }, { status: 502 });
  } catch {
    return NextResponse.json({ ok: false, code: "net" }, { status: 502 });
  }
}

/** 점검용: 시트 웹앱이 살아 있는지 (주소는 보여 주지 않는다) */
export async function GET() {
  try {
    const r = await fetch(WEBHOOK, { cache: "no-store" });
    const d = (await r.json().catch(() => null)) as { ok?: boolean; rows?: number } | null;
    return NextResponse.json({ ok: !!d?.ok, rows: d?.rows ?? null });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
