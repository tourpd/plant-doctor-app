// 위성 숫자를 농민이 알아듣는 말로 바꾼다 (화면에서 쓴다)
import type { SatImage, SatPoint } from "./satellite";

export type SatLevel = "warn" | "watch" | "good" | "info";
export type SatAdvice = { level: SatLevel; title: string; body: string; askPhoto: boolean };

/** 식생지수 → 쉬운 말 */
export function greenWord(v: number): string {
  if (v >= 0.6) return "잎이 무성함";
  if (v >= 0.4) return "보통";
  if (v >= 0.2) return "잎이 적음";
  return "맨땅에 가까움";
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
}

/** 10월 중순~2월: 식생지수가 계절 때문에 저절로 내려가는 때 */
export function isColdSeason(ymd: string): boolean {
  const m = Number(ymd.slice(5, 7)), d = Number(ymd.slice(8, 10));
  return m >= 11 || m <= 2 || (m === 10 && d >= 15);
}

/** 밭 안에서 유난히 약한 곳이 어느 쪽인지 */
export function weakSpot(img: SatImage): { share: number; side: string } | null {
  const inside: { x: number; y: number; v: number }[] = [];
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const v = img.ndvi[y * img.w + x];
      if (v === null) continue;
      const inF = img.inside ? img.inside[y * img.w + x] === 1 : (x + 0.5 - img.cx) ** 2 + (y + 0.5 - img.cy) ** 2 <= img.rPx ** 2;
      if (inF) inside.push({ x, y, v });
    }
  }
  if (inside.length < 6) return null;
  const mean = inside.reduce((s, p) => s + p.v, 0) / inside.length;
  if (mean < 0.3) return null; // 작물이 거의 없을 때는 고르지 않은 게 당연하다
  const weak = inside.filter((p) => p.v < mean - 0.15);
  const share = weak.length / inside.length;
  if (share < 0.15) return null;
  const dx = weak.reduce((s, p) => s + p.x + 0.5, 0) / weak.length - img.cx;
  const dy = weak.reduce((s, p) => s + p.y + 0.5, 0) / weak.length - img.cy;
  const far = Math.hypot(dx, dy);
  let side = "밭 여기저기";
  if (far > img.rPx * 0.25) {
    const ns = dy < -Math.abs(dx) / 2 ? "북" : dy > Math.abs(dx) / 2 ? "남" : "";
    const ew = dx > Math.abs(dy) / 2 ? "동" : dx < -Math.abs(dy) / 2 ? "서" : "";
    side = `밭 ${ns}${ew}쪽`;
  }
  return { share, side };
}

export function satAdvice(series: SatPoint[], image: SatImage | null, type: string | undefined, todayYmd: string): SatAdvice[] {
  const out: SatAdvice[] = [];
  if (type === "시설하우스" || type === "스마트팜") {
    out.push({
      level: "info",
      title: "하우스 안은 위성이 못 봐요",
      body: "위성에는 비닐·지붕만 보입니다. 하우스 작물은 사진 진단으로 살펴 주세요.",
      askPhoto: true,
    });
    return out;
  }
  const clear = series.filter((p): p is SatPoint & { ndvi: number } => p.ndvi !== null);
  if (clear.length === 0) {
    out.push({
      level: "info",
      title: "최근 맑게 찍힌 날이 없어요",
      body: "구름 때문에 위성이 밭을 못 봤습니다. 맑은 날 다시 찍히면 알려 드립니다.",
      askPhoto: false,
    });
    return out;
  }
  const last = clear[clear.length - 1];
  const age = daysBetween(last.date, todayYmd);
  // 2~5주 전 맑은 날과 비교한다
  const prev = [...clear].reverse().find((p) => {
    const d = daysBetween(p.date, last.date);
    return d >= 12 && d <= 40;
  });

  if (prev) {
    const diff = last.ndvi - prev.ndvi;
    const rel = prev.ndvi > 0.05 ? diff / prev.ndvi : 0;
    const gap = daysBetween(prev.date, last.date);
    if (last.ndvi < 0.2 && prev.ndvi < 0.2) {
      out.push({
        level: "info",
        title: "밭이 맨땅에 가깝게 보여요",
        body: "수확 뒤·겨울·심기 전이라면 정상입니다. 작물이 자라는 중인데 이렇다면 밭에 가 보세요.",
        askPhoto: false,
      });
    } else if (diff <= -0.1 && rel <= -0.2 && isColdSeason(last.date)) {
      // 늦가을~겨울에는 낙엽·추위로 저절로 줄어든다. 병으로 몰아 겁주지 않는다
      out.push({
        level: "watch",
        title: `${gap}일 사이 작물 활력이 ${Math.round(-rel * 100)}% 줄었어요`,
        body: "늦가을·겨울에는 추위와 낙엽으로 저절로 줄어드는 때입니다. 수확·밭갈이를 했다면 정상이고, 월동 작물(마늘·양파·보리)이 눈에 띄게 누렇다면 가까이 찍어 진단받으세요.",
        askPhoto: true,
      });
    } else if (diff <= -0.1 && rel <= -0.2) {
      out.push({
        level: "warn",
        title: `${gap}일 사이 작물 활력이 ${Math.round(-rel * 100)}% 떨어졌어요`,
        body: "수확·풀베기·밭갈이를 하지 않았는데 떨어졌다면 병해충·물 부족·냉해일 수 있습니다. 밭에 가서 약해 보이는 곳을 찍어 진단받으세요.",
        askPhoto: true,
      });
    } else if (diff <= -0.05) {
      out.push({
        level: "watch",
        title: "작물 활력이 조금 줄었어요",
        body: `${gap}일 전보다 조금 낮습니다. 다음 위성 사진을 함께 지켜보세요.`,
        askPhoto: false,
      });
    } else if (diff >= 0.05) {
      out.push({ level: "good", title: "작물이 잘 자라고 있어요", body: `${gap}일 전보다 잎이 늘었습니다.`, askPhoto: false });
    } else {
      out.push({ level: "good", title: "큰 변화 없이 고르게 보여요", body: `${gap}일 전과 비슷합니다.`, askPhoto: false });
    }
  } else {
    out.push({
      level: "info",
      title: `지금 밭 상태: ${greenWord(last.ndvi)}`,
      body: "비교할 이전 맑은 사진이 아직 부족합니다. 다음 사진부터 변화를 알려 드립니다.",
      askPhoto: false,
    });
  }

  const spot = image && image.date === last.date ? weakSpot(image) : null;
  if (spot) {
    out.push({
      level: "warn",
      title: `${spot.side}이 유난히 약해 보여요`,
      body: `밭의 ${Math.round(spot.share * 100)}% 정도가 주변보다 잎이 적습니다. 그쪽 작물을 가까이 찍어 진단받으세요.`,
      askPhoto: true,
    });
  }
  if (age > 20) {
    out.push({
      level: "info",
      title: `가장 최근 맑은 사진이 ${age}일 전이에요`,
      body: "그 뒤로는 구름이 끼어 밭이 안 보였습니다.",
      askPhoto: false,
    });
  }
  return out;
}

/** 식생지수 → 지도 색 (빨강→노랑→초록) */
export function ndviColor(v: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (v - 0.1) / 0.6));
  if (t < 0.5) {
    const k = t / 0.5;
    return [214, Math.round(64 + (190 - 64) * k), 52];
  }
  const k = (t - 0.5) / 0.5;
  return [Math.round(214 - (214 - 40) * k), Math.round(190 - (190 - 150) * k), Math.round(52 + (70 - 52) * k)];
}
