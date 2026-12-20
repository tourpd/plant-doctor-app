// app/api/v2/journal/route.ts
// 영농일지 중앙 저장 — 농민 휴대폰이 보낸 기록 한 줄을 구글시트(포토닥터_영농일지_DB)에 쌓는다.
// 개인을 알아볼 수 있는 값(이름·전화번호·밭 이름)은 받지도, 넘기지도 않는다.
// 시트 웹앱 주소·공유 토큰은 Vercel 환경변수 JOURNAL_WEBHOOK_URL / JOURNAL_WEBHOOK_TOKEN 으로 받는다.
import { NextResponse } from "next/server";

export const runtime = "nodejs";

// ⚠️ 임시 유지: 이 작업 환경에는 Vercel 환경변수 쓰기 권한이 없어, 지금 지우면 라이브 영농일지 저장이
// 끊긴다. Vercel에 JOURNAL_WEBHOOK_URL(새 배포 URL)과 JOURNAL_WEBHOOK_TOKEN을 등록하고
// Apps Script 새 배포로 옛 주소를 폐기한 뒤 이 상수를 삭제한다. (work/apps_script_token_patch.js 참고)
const LEGACY_FALLBACK_WEBHOOK =
  "https://script.google.com/macros/s/AKfycbwDzqaup3vWeU9cHD-KHF1l5QIWFlC8BwmthFH3VjGOl9BN-79VX-xVcZhHN3Q6_KGBSw/exec";

const COLS = 21;
const MAX_ROWS = 40;
const MAX_BODY_BYTES = 128 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WINDOW = 40;

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
let warnedLegacyFallback = false;

function getWebhookConfig() {
  const envUrl = (process.env.JOURNAL_WEBHOOK_URL || "").trim();
  const token = (process.env.JOURNAL_WEBHOOK_TOKEN || "").trim();
  return { url: envUrl || LEGACY_FALLBACK_WEBHOOK, fromEnv: !!envUrl, token };
}

function logJournalError(code: string, meta: Record<string, unknown> = {}) {
  // URL·토큰 값은 절대 남기지 않는다.
  console.error(
    JSON.stringify({
      tag: "journal_webhook_error",
      code,
      at: new Date().toISOString(),
      ...meta,
    })
  );
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return (req.headers.get("x-real-ip") || "").trim() || "unknown";
}

/** 서버리스 인스턴스 1개 안에서의 간단한 속도 제한 (완전한 분산 제한은 아님) */
function checkRateLimit(key: string): { ok: boolean; retryAfterSec?: number } {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true };
  }
  if (bucket.count >= RATE_MAX_PER_WINDOW) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { ok: true };
}

/** 브라우저 Origin/Referer가 이 서비스(또는 명시 허용 도메인)인지 확인 */
function isAllowedOrigin(req: Request): boolean {
  const source = req.headers.get("origin") || req.headers.get("referer");
  if (!source) return true; // 비브라우저 호출(서버 간·점검)은 용량·속도 제한으로 막는다

  let u: URL;
  try {
    u = new URL(source);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;

  const reqHost = (
    (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0] || ""
  )
    .trim()
    .toLowerCase();
  if (reqHost && u.host.toLowerCase() === reqHost) return true;

  const allowed = (process.env.JOURNAL_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.includes(u.origin.toLowerCase())) return true;

  // 로컬 개발
  if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return true;

  return false;
}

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
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ ok: false, code: "origin" }, { status: 403 });
  }

  const rl = checkRateLimit(clientIp(req));
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, code: "rate-limit" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec ?? 60) } }
    );
  }

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.includes("application/json")) {
    return NextResponse.json({ ok: false, code: "content-type" }, { status: 415 });
  }

  const declaredLen = Number(req.headers.get("content-length") || "");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, code: "too-large" }, { status: 413 });
  }

  const rawText = await req.text().catch(() => null);
  if (rawText == null) return NextResponse.json({ ok: false, code: "bad-body" }, { status: 400 });
  if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, code: "too-large" }, { status: 413 });
  }

  let body: { rows?: unknown } | null = null;
  try {
    body = JSON.parse(rawText) as { rows?: unknown };
  } catch {
    body = null;
  }
  if (!body) return NextResponse.json({ ok: false, code: "bad-json" }, { status: 400 });

  const rawList = Array.isArray(body.rows) ? body.rows : [];
  if (rawList.length > MAX_ROWS) {
    return NextResponse.json({ ok: false, code: "too-many-rows" }, { status: 413 });
  }
  const rows = rawList.map(toRow).filter((r): r is string[] => !!r && r.length === COLS);
  if (rows.length === 0) return NextResponse.json({ ok: false, code: "no-row" }, { status: 400 });

  const cfg = getWebhookConfig();
  if (!cfg.url) {
    logJournalError("webhook-url-missing", { sent: rows.length });
    return NextResponse.json({ ok: false, code: "no-webhook" }, { status: 502 });
  }
  if (!cfg.fromEnv && !warnedLegacyFallback) {
    warnedLegacyFallback = true;
    console.warn(
      JSON.stringify({
        tag: "journal_webhook_fallback",
        message: "JOURNAL_WEBHOOK_URL is not set; using legacy fallback URL",
        at: new Date().toISOString(),
      })
    );
  }

  try {
    // Apps Script 웹앱은 302로 답하고 실제 JSON은 그 주소를 한 번 더 불러야 나온다
    const payload = cfg.token ? { v: 2, rows, token: cfg.token } : { v: 2, rows };
    const r = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "manual",
      cache: "no-store",
    });

    if (r.status === 200) {
      const d = (await r.json().catch(() => null)) as
        | { ok?: boolean; added?: number; code?: string }
        | null;
      if (d?.ok) return NextResponse.json({ ok: true, added: d.added ?? 0, sent: rows.length });
      logJournalError("upstream-not-ok", {
        upstreamCode: d?.code ?? null,
        fromEnv: cfg.fromEnv,
        tokenSet: !!cfg.token,
        sent: rows.length,
      });
      return NextResponse.json({ ok: false, code: "sheet" }, { status: 502 });
    }

    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      if (loc) {
        const probe = await fetch(loc, { cache: "no-store" }).catch(() => null);
        const d = probe
          ? ((await probe.json().catch(() => null)) as { ok?: boolean; code?: string } | null)
          : null;
        if (d && d.ok === false) {
          logJournalError("upstream-probe-not-ok", {
            upstreamCode: d.code ?? null,
            fromEnv: cfg.fromEnv,
            tokenSet: !!cfg.token,
            sent: rows.length,
          });
          return NextResponse.json({ ok: false, code: "sheet" }, { status: 502 });
        }
      }
      // 302면 시트로 넘어간 것 — 기록은 들어갔다
      return NextResponse.json({ ok: true, sent: rows.length });
    }

    logJournalError("http-error", {
      status: r.status,
      fromEnv: cfg.fromEnv,
      tokenSet: !!cfg.token,
      sent: rows.length,
    });
    return NextResponse.json({ ok: false, code: `http-${r.status}` }, { status: 502 });
  } catch (e) {
    logJournalError("net", {
      fromEnv: cfg.fromEnv,
      tokenSet: !!cfg.token,
      sent: rows.length,
      message: e instanceof Error ? e.message : String(e),
    });
    return NextResponse.json({ ok: false, code: "net" }, { status: 502 });
  }
}

/** 점검용 GET 은 불필요한 내부 상태 노출이라 막는다 (앱은 POST 만 사용) */
export async function GET() {
  return NextResponse.json(
    { ok: false, code: "method-not-allowed" },
    { status: 405, headers: { Allow: "POST" } }
  );
}
