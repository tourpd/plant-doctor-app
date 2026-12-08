// 휴대폰에서 브이월드를 바로 부른다 (대표님 승인, 2026-12-08).
// 브이월드는 클라우드 서버 접속을 자주 끊어서, 농민 휴대폰(국내 망)에서 직접 받는 게 가장 확실하다.
// 브이월드 열쇠는 웹페이지용 열쇠라 등록한 사이트 주소에서만 통한다.
import { parseAddress, parseParcel, type Parcel } from "./vworldParse";

// 휴대폰용 열쇠는 Vercel 환경변수 NEXT_PUBLIC_VWORLD_KEY 에 대표님이 직접 넣는다(공개용으로 표시된 열쇠).
// 서버용 VWORLD_KEY 는 그대로 서버에만 둔다. 공개 열쇠가 없으면 예전처럼 서버를 거친다.
const KEY = (process.env.NEXT_PUBLIC_VWORLD_KEY ?? "").trim();
const DOMAIN = process.env.NEXT_PUBLIC_VWORLD_DOMAIN ?? "https://plant-doctor-app.vercel.app";
export function hasDirect() {
  return !!KEY;
}

/** 항공사진 타일 주소: 열쇠가 있으면 브이월드에서 바로, 없으면 우리 서버를 거쳐서 */
export function vwTile(z: number, x: number, y: number): string {
  return KEY ? `https://api.vworld.kr/req/wmts/1.0.0/${KEY}/Satellite/${z}/${y}/${x}.jpeg` : `/api/v2/vworld/tile?z=${z}&x=${x}&y=${y}`;
}
/** 일반 지도(길·마을 이름이 나오는 지도) 타일. 공개 열쇠가 있을 때만 */
export function vwBaseTile(z: number, x: number, y: number): string {
  return `https://api.vworld.kr/req/wmts/1.0.0/${KEY}/Base/${z}/${y}/${x}.png`;
}
/** 지적도(필지 경계선) 한 조각 — 타일과 같은 자리에 겹쳐 놓는 투명 그림 */
export function vwCadastral(z: number, x: number, y: number): string {
  const W = 2 * Math.PI * 6378137, n = 2 ** z;
  const minx = (x / n) * W - W / 2, maxx = ((x + 1) / n) * W - W / 2, maxy = W / 2 - (y / n) * W, miny = W / 2 - ((y + 1) / n) * W;
  const q = new URLSearchParams({
    SERVICE: "WMS", REQUEST: "GetMap", VERSION: "1.3.0", LAYERS: "lp_pa_cbnd_bubun", STYLES: "lp_pa_cbnd_bubun_line", CRS: "EPSG:3857",
    BBOX: `${minx},${miny},${maxx},${maxy}`, WIDTH: "256", HEIGHT: "256", FORMAT: "image/png", TRANSPARENT: "true", KEY, DOMAIN,
  });
  return `https://api.vworld.kr/req/wms?${q.toString()}`;
}

// 브이월드 API는 다른 사이트의 fetch를 막아 두어(CORS) script 방식(JSONP)으로 받는다
function jsonp(url: string, ms = 10000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const cb = `vw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const w = window as unknown as Record<string, unknown>;
    const s = document.createElement("script");
    const done = () => {
      clearTimeout(t);
      delete w[cb];
      s.remove();
    };
    const t = setTimeout(() => {
      done();
      reject(new Error("브이월드 응답 없음"));
    }, ms);
    w[cb] = (d: unknown) => {
      done();
      resolve(d);
    };
    s.onerror = () => {
      done();
      reject(new Error("브이월드 연결 실패"));
    };
    s.src = `${url}&callback=${cb}`;
    document.head.appendChild(s);
  });
}

function qs(extra: Record<string, string>) {
  const p: Record<string, string> = { key: KEY, format: "json", crs: "EPSG:4326", ...extra };
  if (DOMAIN) p.domain = DOMAIN;
  return new URLSearchParams(p).toString();
}

export type Lookup = { ok: true; lat: number; lon: number; parcel: Parcel | null } | { ok: false; error: string };

/** 자리(또는 지번 주소 글자)로 필지 찾기 — 휴대폰에서 직접 */
export async function lookupDirect(q: { lat: number; lon: number } | { text: string }): Promise<Lookup> {
  let lat: number, lon: number;
  if ("text" in q) {
    const d = await jsonp(`https://api.vworld.kr/req/search?${qs({ service: "search", request: "search", version: "2.0", size: "1", page: "1", query: q.text, type: "address", category: "parcel" })}`);
    const hit = parseAddress(d, q.text);
    if (!hit) return { ok: false, error: "주소를 찾지 못했습니다. 시·군부터 번지까지 적어 주세요." };
    lat = hit.lat;
    lon = hit.lon;
  } else {
    lat = q.lat;
    lon = q.lon;
  }
  const at = async (lo: number, la: number) =>
    parseParcel(await jsonp(`https://api.vworld.kr/req/data?${qs({ service: "data", request: "GetFeature", data: "LP_PA_CBND_BUBUN", geometry: "true", size: "1", geomFilter: `POINT(${lo} ${la})` })}`));
  let parcel = await at(lon, lat);
  // 못 찾으면 한 번 더, 그래도 없으면 5m쯤 옆 네 군데를 본다 (경계선 바로 위를 찍은 경우)
  if (!parcel) parcel = await at(lon, lat).catch(() => null);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (parcel) break;
    parcel = await at(lon + dx * 0.00006, lat + dy * 0.00005).catch(() => null);
  }
  return { ok: true, lat, lon, parcel };
}
