// 브이월드 응답 풀기 — 서버와 휴대폰 양쪽에서 같이 쓴다
export type Parcel = { lat: number; lon: number; ring: number[][]; addr: string; areaM2: number; jimok?: string };

// 지적도 지번 끝에 붙는 지목 한 글자 → 농민이 아는 말
const JIMOK: Record<string, string> = {
  전: "밭(전)", 답: "논(답)", 과: "과수원", 목: "목장용지", 임: "임야", 대: "대지(집터)", 도: "도로", 구: "도랑(구거)", 유: "저수지(유지)",
  천: "하천", 제: "둑(제방)", 잡: "잡종지", 창: "창고용지", 장: "공장용지", 묘: "묘지", 학: "학교용지", 종: "종교용지", 수: "수도용지",
  공: "공원", 체: "체육용지", 차: "주차장", 주: "주유소용지", 철: "철도용지", 양: "양어장", 원: "유원지", 사: "사적지", 염: "염전", 광: "광천지",
};
export function jimokOf(jibun: string): string | undefined {
  const m = jibun.trim().match(/([가-힣])$/);
  return m ? JIMOK[m[1]] : undefined;
}

function ringArea(ring: number[][]): number {
  // 위경도 → 미터로 어림해 넓이를 잰다
  const lat0 = (ring[0][1] * Math.PI) / 180;
  const pts = ring.map(([lo, la]) => [lo * 111320 * Math.cos(lat0), la * 110540]);
  let a2 = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a2 += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(a2) / 2;
}

/** 필지 응답(GetFeature LP_PA_CBND_BUBUN) → 경계·중심·주소·넓이 */
export function parseParcel(d: unknown): Parcel | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const f = (d as any)?.response?.result?.featureCollection?.features?.[0];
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
  return { lat: cLat, lon: cLon, ring: ring.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]), addr, areaM2: Math.round(ringArea(ring)), jimok: jimokOf(String(f?.properties?.jibun ?? "")) };
}

/** 주소 검색 응답 → 좌표 */
export function parseAddress(d: unknown, text: string): { lat: number; lon: number; title: string } | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const it = (d as any)?.response?.result?.items?.[0];
  const x = Number(it?.point?.x), y = Number(it?.point?.y);
  if (!(x > 0 && y > 0)) return null;
  return { lat: y, lon: x, title: String(it?.address?.parcel ?? it?.title ?? text) };
}
