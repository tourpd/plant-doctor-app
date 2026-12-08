// 브이월드 항공사진 타일을 대신 받아 준다 (열쇠를 휴대폰에 내보내지 않는다)
import { VWORLD_KEY } from "../../../../v2/lib/vworld";

export const runtime = "nodejs";
export const preferredRegion = "icn1";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const z = Number(u.searchParams.get("z")), x = Number(u.searchParams.get("x")), y = Number(u.searchParams.get("y"));
  if (!VWORLD_KEY) return new Response("no key", { status: 503 });
  if (!(Number.isInteger(z) && z >= 6 && z <= 19 && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0)) {
    return new Response("bad tile", { status: 400 });
  }
  const res = await fetch(`https://api.vworld.kr/req/wmts/1.0.0/${VWORLD_KEY}/Satellite/${z}/${y}/${x}.jpeg`);
  if (!res.ok) return new Response("tile error", { status: 502 });
  return new Response(res.body, {
    headers: {
      "content-type": res.headers.get("content-type") ?? "image/jpeg",
      "cache-control": "public, max-age=604800, s-maxage=2592000, immutable",
    },
  });
}
