// 농민 회원: 가입·들어오기(POST), 밭·알림 주소 맡기기(PUT), 내 정보(GET), 탈퇴(DELETE)
import { NextResponse } from "next/server";
import { auth, cleanFields, cleanName, cleanPhone, farmersReady, login, signup, validPhone, validPin } from "../../../v2/lib/farmers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: no });

export async function POST(req: Request) {
  if (!farmersReady()) return bad("가입 저장소가 아직 준비되지 않았습니다.", 503);
  const o = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const phone = cleanPhone(o.phone);
  if (!validPhone(phone)) return bad("휴대폰 번호를 다시 확인해 주세요. (예: 010-1234-5678)");
  if (!validPin(o.pin)) return bad("숫자 4자리를 넣어 주세요.");
  try {
    if (o.mode === "login") {
      const r = await login({ phone, pin: o.pin });
      return "error" in r ? bad(r.error, 401) : NextResponse.json({ ok: true, ...r }, { headers: no });
    }
    const name = cleanName(o.name);
    if (name.length < 2) return bad("이름을 적어 주세요.");
    if (o.consent !== true) return bad("개인정보 수집·이용에 동의해야 가입할 수 있습니다.");
    const r = await signup({ name, phone, pin: o.pin, fields: cleanFields(o.fields), marketing: o.marketing === true });
    return "error" in r ? bad(r.error, 409) : NextResponse.json({ ok: true, ...r }, { headers: no });
  } catch (e) {
    console.error("❌ FARMER POST:", e);
    return bad("지금은 가입을 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.", 500);
  }
}

export async function GET(req: Request) {
  if (!farmersReady()) return bad("준비 중", 503);
  const me = await auth(req).catch(() => null);
  if (!me) return bad("다시 들어와 주세요.", 401);
  const f = me.farmer;
  return NextResponse.json({ ok: true, name: f.name, phone: f.phone, fields: f.fields ?? [], marketing: !!f.marketing, watch: f.watch ?? {}, push: !!f.subscription }, { headers: no });
}

export async function PUT(req: Request) {
  if (!farmersReady()) return bad("준비 중", 503);
  const me = await auth(req).catch(() => null);
  if (!me) return bad("다시 들어와 주세요.", 401);
  const o = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const up: Record<string, unknown> = { updatedAt: Date.now() };
  if (Array.isArray(o.fields)) up.fields = cleanFields(o.fields);
  if (o.subscription === null) up.subscription = null;
  else if (o.subscription && typeof o.subscription === "object") {
    const s = o.subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (s.endpoint?.startsWith("https://") && s.keys?.p256dh && s.keys?.auth) up.subscription = { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
  }
  if (typeof o.marketing === "boolean") {
    up.marketing = o.marketing;
    up.marketingAt = Date.now();
  }
  await me.ref.update(up);
  return NextResponse.json({ ok: true }, { headers: no });
}

/** 탈퇴: 서버에 맡긴 이름·전화번호·밭을 모두 지운다 */
export async function DELETE(req: Request) {
  if (!farmersReady()) return bad("준비 중", 503);
  const me = await auth(req).catch(() => null);
  if (!me) return bad("다시 들어와 주세요.", 401);
  await me.ref.delete();
  return NextResponse.json({ ok: true }, { headers: no });
}
