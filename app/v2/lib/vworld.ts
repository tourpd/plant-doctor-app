// 국토교통부 브이월드(공간정보 오픈플랫폼) — 항공사진과 지번(필지) 경계. 서버에서만 쓴다.
// 열쇠: VWORLD_KEY, 열쇠에 등록한 주소: VWORLD_DOMAIN (없으면 정식 주소)
export const VWORLD_KEY = (process.env.VWORLD_KEY ?? "").trim();
export const VWORLD_DOMAIN = process.env.VWORLD_DOMAIN ?? "https://plant-doctor-app.vercel.app";

export type Parcel = { lat: number; lon: number; ring: number[][]; addr: string; areaM2: number };

function ringArea(ring: number[][]): number {
  // 위경도 → 미터로 어림해 넓이를 잰다
  const lat0 = (ring[0][1] * Math.PI) / 180;
  const pts = ring.map(([lo, la]) => [lo * 111320 * Math.cos(lat0), la * 110540]);
  let a2 = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a2 += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(a2) / 2;
}

/** 이 자리가 들어 있는 필지 */
export async function parcelAt(lat: number, lon: number): Promise<Parcel | null> {
  const q = new URLSearchParams({
    service: "data",
    request: "GetFeature",
    data: "LP_PA_CBND_BUBUN",
    key: VWORLD_KEY,
    domain: VWORLD_DOMAIN,
    format: "json",
    crs: "EPSG:4326",
    geometry: "true",
    size: "1",
    geomFilter: `POINT(${lon} ${lat})`,
  });
  const res = await fetch(`https://api.vworld.kr/req/data?${q.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`브이월드 필지 ${res.status}`);
  const d = await res.json();
  const f = d?.response?.result?.featureCollection?.features?.[0];
  const g = f?.geometry;
  const outer: unknown = g?.type === "MultiPolygon" ? g.coordinates?.[0]?.[0] : g?.type === "Polygon" ? g.coordinates?.[0] : null;
  if (!Array.isArray(outer) || outer.length < 3) return null;
  let ring = (outer as number[][]).map((p) => [Number(p[0]), Number(p[1])]);
  // 점이 너무 많으면 주소창에 실을 수 있게 솎는다
  if (ring.length > 80) {
    const step = Math.ceil(ring.length / 80);
    ring = ring.filter((_, i) => i % step === 0);
  }
  const cLon = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cLat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const addr = String(f?.properties?.addr ?? f?.properties?.jibun ?? "");
  return { lat: cLat, lon: cLon, ring: ring.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]), addr, areaM2: Math.round(ringArea(ring)) };
}

/** 지번 주소 글자 → 좌표 */
export async function findAddress(text: string): Promise<{ lat: number; lon: number; title: string } | null> {
  const q = new URLSearchParams({
    service: "search",
    request: "search",
    version: "2.0",
    crs: "EPSG:4326",
    size: "1",
    page: "1",
    query: text,
    type: "address",
    category: "parcel",
    format: "json",
    key: VWORLD_KEY,
    domain: VWORLD_DOMAIN,
  });
  const res = await fetch(`https://api.vworld.kr/req/search?${q.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`브이월드 검색 ${res.status}`);
  const d = await res.json();
  const it = d?.response?.result?.items?.[0];
  const x = Number(it?.point?.x), y = Number(it?.point?.y);
  if (!(x > 0 && y > 0)) return null;
  return { lat: y, lon: x, title: String(it?.address?.parcel ?? it?.title ?? text) };
}
