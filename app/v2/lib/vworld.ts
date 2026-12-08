// 국토교통부 브이월드(공간정보 오픈플랫폼) — 항공사진과 지번(필지) 경계. 서버에서만 쓴다.
// 열쇠: VWORLD_KEY, 열쇠에 등록한 주소: VWORLD_DOMAIN (없으면 정식 주소)
export const VWORLD_KEY = (process.env.VWORLD_KEY ?? "").trim();
export const VWORLD_DOMAIN = process.env.VWORLD_DOMAIN ?? "https://plant-doctor-app.vercel.app";

import { parseAddress, parseParcel } from "./vworldParse";
export type { Parcel } from "./vworldParse";
import type { Parcel } from "./vworldParse";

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
  return parseParcel(await res.json());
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
  return parseAddress(await res.json(), text);
}
