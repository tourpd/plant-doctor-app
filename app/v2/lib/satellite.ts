// 위성으로 본 내 밭 — 서버에서만 쓴다.
// 유럽우주국 센티넬-2 위성(5일마다 같은 곳을 10m 해상도로 찍음)의 공개 자료를
// AWS 공개 저장소(Earth Search)에서 내 밭 부분만 잘라 읽는다. 열쇠·요금 없음.
import { fromUrl } from "geotiff";

const STAC = "https://earth-search.aws.element84.com/v1/search";

/** 한 날짜의 내 밭 상태 */
export type SatPoint = {
  date: string; // YYYY-MM-DD
  ndvi: number | null; // 밭 평균 식생지수 (-1~1, 높을수록 잎이 무성함)
  clear: number; // 밭 위가 구름 없이 보인 비율 (0~1)
};

/** 가장 최근에 맑게 찍힌 사진 한 장 */
export type SatImage = {
  date: string;
  w: number;
  h: number;
  px: number; // 한 칸 크기 (m)
  rgb: number[]; // 실제 색 사진 w*h*3 (0~255)
  ndvi: (number | null)[]; // 칸마다 식생지수 (구름은 null)
  cx: number; // 밭 중심 칸 위치 (x)
  cy: number;
  rPx: number; // 밭 반지름 (칸)
  inside: number[]; // 칸이 밭 안이면 1
  ring?: number[][]; // 지번 경계선 (칸 좌표)
};

export type SatResult = {
  ok: true;
  series: SatPoint[]; // 오래된 것부터
  image: SatImage | null;
  checked: number; // 살펴본 위성 사진 수
  source: string;
};

type Asset = {
  href: string;
  "proj:transform"?: number[];
  "raster:bands"?: { scale?: number; offset?: number }[];
};
type Item = {
  id: string;
  properties: {
    datetime: string;
    "proj:epsg"?: number;
    "eo:cloud_cover"?: number;
    "earthsearch:boa_offset_applied"?: boolean;
  };
  assets: Record<string, Asset>;
};

// ───── 위경도 → UTM (센티넬-2 사진이 쓰는 좌표) ─────
export function toUtm(lat: number, lon: number, zone: number): { e: number; n: number } {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const phi = (lat * Math.PI) / 180;
  const lam0 = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const T = Math.tan(phi) ** 2;
  const C = ep2 * Math.cos(phi) ** 2;
  const A = Math.cos(phi) * (lam - lam0);
  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
  const e =
    k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5) / 120) +
    500000;
  const n =
    k0 *
    (M +
      N *
        Math.tan(phi) *
        (A ** 2 / 2 +
          ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24 +
          ((61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6) / 720));
  return { e, n };
}

/** 평수 → 밭을 원으로 볼 때 반지름(m). 모르면 30m */
export function fieldRadius(areaPyeong?: number): number {
  if (!areaPyeong || areaPyeong <= 0) return 30;
  const r = Math.sqrt((areaPyeong * 3.3058) / Math.PI);
  return Math.max(15, Math.min(200, r));
}

type Win = { x0: number; y0: number; x1: number; y1: number };

/** UTM 사각형 → 그 사진의 칸 범위 */
function windowFor(t: number[], e0: number, n0: number, e1: number, n1: number): Win {
  // t = [크기x, 0, 원점x, 0, -크기y, 원점y]
  const x0 = Math.floor((e0 - t[2]) / t[0]);
  const x1 = Math.ceil((e1 - t[2]) / t[0]);
  const y0 = Math.floor((n1 - t[5]) / t[4]);
  const y1 = Math.ceil((n0 - t[5]) / t[4]);
  return { x0, y0, x1, y1 };
}

async function readWindow(href: string, win: Win): Promise<ArrayLike<number>> {
  const tiff = await fromUrl(href, { allowFullFile: false });
  const img = await tiff.getImage();
  const w = img.getWidth(), h = img.getHeight();
  if (win.x0 < 0 || win.y0 < 0 || win.x1 > w || win.y1 > h) throw new Error("밭이 사진 가장자리 밖");
  const r = await img.readRasters({ window: [win.x0, win.y0, win.x1, win.y1], samples: [0] });
  return (r as unknown as ArrayLike<number>[])[0];
}

/** 칸 값 → 반사율. Earth Search가 이미 -1000 보정을 해 둔 사진(boa_offset_applied)은 보정을 또 빼면 안 된다 */
function refl(asset: Asset, dn: number, offsetDone: boolean): number {
  const b = asset["raster:bands"]?.[0];
  return dn * (b?.scale ?? 0.0001) + (offsetDone ? 0 : b?.offset ?? 0);
}

// 구름·그림자·눈 등 땅이 안 보이는 칸 (SCL 분류값). 4=식물 5=맨땅 6=물 은 보이는 칸
const VISIBLE = new Set([4, 5, 6]);

type Scene = { point: SatPoint; image?: SatImage };

/** 사진 한 장에서 내 밭 부분만 읽는다 */
async function readScene(
  item: Item,
  lat: number,
  lon: number,
  radius: number,
  wantImage: boolean,
  ringLL?: number[][]
): Promise<Scene | null> {
  const epsg = item.properties["proj:epsg"];
  if (!epsg || epsg < 32601 || epsg > 32660) return null;
  const zone = epsg - 32600;
  let { e, n } = toUtm(lat, lon, zone);
  // 지번 경계가 있으면 그 모양대로 계산한다. 너무 작은 필지(약 450평 아래)는 칸이 모자라 같은 넓이의 동그라미로 본다
  let ringU: { e: number; n: number }[] | null = null;
  let useRing = false;
  if (ringLL && ringLL.length >= 3) {
    ringU = ringLL.map(([lo, la]) => toUtm(la, lo, zone));
    e = ringU.reduce((s, p) => s + p.e, 0) / ringU.length;
    n = ringU.reduce((s, p) => s + p.n, 0) / ringU.length;
    let a2 = 0;
    for (let i = 0, j = ringU.length - 1; i < ringU.length; j = i++) a2 += ringU[j].e * ringU[i].n - ringU[i].e * ringU[j].n;
    const areaM2 = Math.abs(a2) / 2;
    useRing = areaM2 >= 1500;
    radius = useRing ? Math.max(10, ...ringU.map((p) => Math.hypot(p.e - e, p.n - n))) : Math.max(15, Math.sqrt(areaM2 / Math.PI));
  }
  const pip = (x: number, y: number) => {
    let hit = false;
    const r = ringU!;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i].n > y !== r[j].n > y && x < ((r[j].e - r[i].e) * (y - r[i].n)) / (r[j].n - r[i].n) + r[i].e) hit = !hit;
    }
    return hit;
  };
  const inside = (ce: number, cn: number, pad: number) =>
    useRing ? pip(ce, cn) : (ce - e) ** 2 + (cn - n) ** 2 <= (radius + pad) ** 2;
  const red = item.assets.red, nir = item.assets.nir, scl = item.assets.scl;
  const done = item.properties["earthsearch:boa_offset_applied"] === true;
  const tR = red?.["proj:transform"], tS = scl?.["proj:transform"];
  if (!red || !nir || !scl || !tR || !tS) return null;

  // 1) 먼저 구름 지도만 읽어서 밭이 보이는지 본다 (가볍다)
  const sWin = windowFor(tS, e - radius, n - radius, e + radius, n + radius);
  const sclArr = await readWindow(scl.href, sWin);
  const sW = sWin.x1 - sWin.x0;
  let inField = 0, seen = 0;
  for (let y = sWin.y0; y < sWin.y1; y++) {
    for (let x = sWin.x0; x < sWin.x1; x++) {
      const ce = tS[2] + (x + 0.5) * tS[0], cn = tS[5] + (y + 0.5) * tS[4];
      if (!inside(ce, cn, tS[0] / 2)) continue;
      inField++;
      if (VISIBLE.has(sclArr[(y - sWin.y0) * sW + (x - sWin.x0)])) seen++;
    }
  }
  const date = item.properties.datetime.slice(0, 10);
  const clear = inField > 0 ? seen / inField : 0;
  if (clear < 0.6) return { point: { date, ndvi: null, clear } };

  // 2) 맑으면 빨강·근적외선을 읽어 식생지수를 낸다. 사진용으로는 주변까지 넓게 읽는다
  const half = wantImage ? Math.max(radius * 3, 160) : radius;
  const win = windowFor(tR, e - half, n - half, e + half, n + half);
  const w = win.x1 - win.x0, h = win.y1 - win.y0;
  const reads: Promise<ArrayLike<number>>[] = [readWindow(red.href, win), readWindow(nir.href, win)];
  const green = item.assets.green, blue = item.assets.blue;
  if (wantImage && green && blue) reads.push(readWindow(green.href, win), readWindow(blue.href, win));
  const sWide = wantImage ? windowFor(tS, e - half, n - half, e + half, n + half) : sWin;
  if (wantImage) reads.push(readWindow(scl.href, sWide));
  const got = await Promise.all(reads);
  const [R, NIR] = got;
  const G = wantImage ? got[2] : undefined, B = wantImage ? got[3] : undefined;
  const SCLw = wantImage ? got[4] : sclArr;
  const swW = sWide.x1 - sWide.x0;

  const ndviGrid: (number | null)[] = new Array(w * h).fill(null);
  const insideGrid: number[] = new Array(w * h).fill(0);
  const rgb: number[] = wantImage ? new Array(w * h * 3).fill(0) : [];
  let sum = 0, cnt = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const ce = tR[2] + (win.x0 + x + 0.5) * tR[0], cn = tR[5] + (win.y0 + y + 0.5) * tR[4];
      const sx = Math.floor((ce - tS[2]) / tS[0]) - sWide.x0, sy = Math.floor((cn - tS[5]) / tS[4]) - sWide.y0;
      const visible = sx >= 0 && sy >= 0 && sx < swW && VISIBLE.has(SCLw[sy * swW + sx]);
      const r = refl(red, R[i], done), ni = refl(nir, NIR[i], done);
      const v = r + ni > 0.01 ? (ni - r) / (ni + r) : null;
      const inF = inside(ce, cn, tR[0] / 2);
      if (inF) insideGrid[i] = 1;
      if (visible && v !== null) {
        ndviGrid[i] = Math.round(v * 100) / 100;
        if (inF) {
          sum += v;
          cnt++;
        }
      }
      if (wantImage && G && B) {
        const tone = (dn: number, a: Asset) => {
          const s = Math.max(0, Math.min(1, refl(a, dn, done) / 0.3));
          return Math.round(Math.pow(s, 0.8) * 255);
        };
        rgb[i * 3] = tone(R[i], red);
        rgb[i * 3 + 1] = tone(G[i], green!);
        rgb[i * 3 + 2] = tone(B[i], blue!);
      }
    }
  }
  const point: SatPoint = { date, ndvi: cnt > 0 ? Math.round((sum / cnt) * 1000) / 1000 : null, clear };
  if (!wantImage) return { point };
  const cx = (e - (tR[2] + win.x0 * tR[0])) / tR[0];
  const cy = (n - (tR[5] + win.y0 * tR[4])) / tR[4];
  const ring = ringU?.map((p) => [(p.e - (tR[2] + win.x0 * tR[0])) / tR[0], (p.n - (tR[5] + win.y0 * tR[4])) / tR[4]]);
  return { point, image: { date, w, h, px: tR[0], rgb, ndvi: ndviGrid, cx, cy, rPx: radius / tR[0], inside: insideGrid, ring } };
}

/** 지난 며칠 동안 내 밭 위성 기록 */
export async function fieldSatellite(
  lat: number,
  lon: number,
  areaPyeong?: number,
  ring?: number[][],
  days = 120
): Promise<SatResult> {
  const radius = fieldRadius(areaPyeong);
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400e3);
  const res = await fetch(STAC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      collections: ["sentinel-2-l2a"],
      intersects: { type: "Point", coordinates: [lon, lat] },
      datetime: `${start.toISOString()}/${end.toISOString()}`,
      query: { "eo:cloud_cover": { lt: 80 } },
      sortby: [{ field: "properties.datetime", direction: "desc" }],
      limit: 60,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`위성 목록 ${res.status}`);
  const data = (await res.json()) as { features?: Item[] };
  const items = Array.isArray(data.features) ? data.features : [];

  // 같은 날 두 장(옆 칸)이 겹치면 한 장만 쓴다
  const byDate = new Map<string, Item[]>();
  for (const it of items) {
    const d = it.properties.datetime.slice(0, 10);
    byDate.set(d, [...(byDate.get(d) ?? []), it]);
  }
  const dates = [...byDate.keys()].sort().reverse();

  const started = Date.now();
  const series: SatPoint[] = [];
  let image: SatImage | null = null;
  let checked = 0;
  // 최근 것부터 4장씩 동시에 읽는다. 시간이 오래 걸리면 거기까지만 보여 준다
  for (let i = 0; i < dates.length && Date.now() - started < 40000; i += 4) {
    const batch = dates.slice(i, i + 4);
    const out = await Promise.all(
      batch.map(async (d) => {
        for (const it of byDate.get(d)!) {
          try {
            const sc = await readScene(it, lat, lon, radius, false, ring);
            if (sc) return sc;
          } catch {
            /* 가장자리 밖이면 같은 날 다른 장으로 */
          }
        }
        return null;
      })
    );
    checked += batch.length;
    for (const sc of out) if (sc) series.push(sc.point);
    if (series.filter((p) => p.ndvi !== null).length >= 10) break;
  }

  // 가장 최근 맑은 날의 사진을 넓게 한 번 더 읽는다
  const latest = series.find((p) => p.ndvi !== null);
  if (latest) {
    for (const it of byDate.get(latest.date) ?? []) {
      try {
        const sc = await readScene(it, lat, lon, radius, true, ring);
        if (sc?.image) {
          image = sc.image;
          break;
        }
      } catch {
        /* 다음 장 */
      }
    }
  }

  series.sort((a, b) => a.date.localeCompare(b.date));
  return { ok: true, series, image, checked, source: "센티넬-2 위성 (유럽우주국, 10m)" };
}
