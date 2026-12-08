// 지도에서 찍은 자리(또는 지번 주소)의 필지 경계를 돌려준다
import { NextResponse } from "next/server";
import { VWORLD_KEY, findAddress, parcelAt } from "../../../../v2/lib/vworld";

export const runtime = "nodejs";
// 브이월드는 해외 서버 접속을 막는 경우가 있어 서울 지역에서 돈다
export const preferredRegion = "icn1";

export async function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get("ping")) return NextResponse.json({ ok: true, on: !!VWORLD_KEY });
  if (!VWORLD_KEY) return NextResponse.json({ ok: false, error: "지도 열쇠가 아직 없습니다." }, { status: 503 });
  if (u.searchParams.get("diag")) {
    // 열쇠 값은 내보내지 않고, 브이월드가 뭐라고 답하는지만 본다
    const k = VWORLD_KEY;
    const shape = { len: k.length, dash: (k.match(/-/g) ?? []).length };
    const out: Record<string, unknown> = { shape, region: process.env.VERCEL_REGION ?? "" };
    try {
      const r = await fetch(`https://api.vworld.kr/req/search?service=search&request=search&version=2.0&crs=EPSG:4326&size=1&page=1&type=address&category=parcel&format=json&query=${encodeURIComponent("홍성군 홍성읍 오관리 1")}&key=${encodeURIComponent(k)}&domain=${encodeURIComponent(process.env.VWORLD_DOMAIN ?? "https://plant-doctor-app.vercel.app")}`, { cache: "no-store" });
      out.search = { status: r.status, body: (await r.text()).split(k).join("***").slice(0, 300) };
    } catch (e) { out.search = String(e) + " | " + String((e as { cause?: unknown }).cause); }
    try {
      const r = await fetch(`https://api.vworld.kr/req/wmts/1.0.0/${k}/Satellite/17/51046/111622.jpeg`, { cache: "no-store" });
      out.tile = { status: r.status, type: r.headers.get("content-type"), body: r.ok ? "" : (await r.text()).split(k).join("***").slice(0, 200) };
    } catch (e) { out.tile = String(e) + " | " + String((e as { cause?: unknown }).cause); }
    try {
      const r = await fetch(`http://api.vworld.kr/req/wmts/1.0.0/${k}/Satellite/17/51046/111622.jpeg`, { cache: "no-store" });
      out.tileHttp = { status: r.status, type: r.headers.get("content-type") };
    } catch (e) { out.tileHttp = String(e) + " | " + String((e as { cause?: unknown }).cause); }
    return NextResponse.json(out);
  }
  try {
    let lat = Number(u.searchParams.get("lat")), lon = Number(u.searchParams.get("lon"));
    const text = (u.searchParams.get("q") ?? "").trim().slice(0, 80);
    if (text) {
      const hit = await findAddress(text);
      if (!hit) return NextResponse.json({ ok: false, error: "주소를 찾지 못했습니다. 시·군부터 번지까지 적어 주세요." });
      lat = hit.lat;
      lon = hit.lon;
    }
    if (!(lat >= 32 && lat <= 39.5 && lon >= 124 && lon <= 132)) {
      return NextResponse.json({ ok: false, error: "위치가 올바르지 않습니다." }, { status: 400 });
    }
    const parcel = await parcelAt(lat, lon);
    return NextResponse.json({ ok: true, lat, lon, parcel });
  } catch (e) {
    console.error("❌ VWORLD ERROR:", e);
    return NextResponse.json({ ok: false, error: "지도 자료를 가져오지 못했습니다." }, { status: 502 });
  }
}
