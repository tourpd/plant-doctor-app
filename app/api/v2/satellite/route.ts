// app/api/v2/satellite/route.ts
// 내 밭의 위성 기록(식생지수 변화 + 최근 맑은 날 사진)을 돌려준다.
import { NextResponse } from "next/server";
import { fieldSatellite } from "../../../v2/lib/satellite";

export const runtime = "nodejs";
export const maxDuration = 60;

// 같은 밭을 여러 번 열어도 위성 자료를 다시 읽지 않게 6시간 기억한다 (서버가 켜져 있는 동안)
const memo = new Map<string, { at: number; body: unknown }>();
const KEEP_MS = 6 * 3600e3;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  const area = Number(url.searchParams.get("area") ?? "");
  if (!(lat >= 32 && lat <= 39.5 && lon >= 124 && lon <= 132)) {
    return NextResponse.json({ ok: false, error: "밭 위치가 올바르지 않습니다." }, { status: 400 });
  }
  // 지번 경계: "경도,위도;경도,위도;…"
  const ring = (url.searchParams.get("ring") ?? "")
    .split(";")
    .map((p) => p.split(",").map(Number))
    .filter((p) => p.length === 2 && p[0] >= 124 && p[0] <= 132 && p[1] >= 32 && p[1] <= 39.5)
    .slice(0, 200);
  const key = `${lat.toFixed(4)},${lon.toFixed(4)},${area > 0 ? Math.round(area) : 0},${url.searchParams.get("ring") ?? ""}`;
  const hit = memo.get(key);
  const headers = { "cache-control": "public, s-maxage=21600, stale-while-revalidate=86400" };
  if (hit && Date.now() - hit.at < KEEP_MS) return NextResponse.json(hit.body, { headers });

  try {
    const body = await fieldSatellite(lat, lon, area > 0 ? area : undefined, ring.length >= 3 ? ring : undefined);
    memo.set(key, { at: Date.now(), body });
    return NextResponse.json(body, { headers });
  } catch (e) {
    console.error("❌ SATELLITE ERROR:", e);
    return NextResponse.json({ ok: false, error: "위성 자료를 가져오지 못했습니다. 잠시 뒤 다시 열어 주세요." }, { status: 502 });
  }
}
