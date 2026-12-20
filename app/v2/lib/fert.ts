// app/v2/lib/fert.ts
// 비료·영양제 양 계산 (브라우저·서버 공용, 순수 계산만).
// 10a = 1,000㎡ = 302.5평. 라벨·표준량은 모두 "10a당"으로 적혀 있다.

export const PYEONG_PER_10A = 302.5;

export type NPK = { n: number; p: number; k: number };
export type FertStd = { crop: string; pre: NPK; post: NPK };

/** 평 → 10a 몇 개분인지 */
export const unitsOf10a = (pyeong: number): number => (pyeong > 0 ? pyeong / PYEONG_PER_10A : 0);

const round = (v: number, d = 1): number => Math.round(v * 10 ** d) / 10 ** d;

/** "21-17-17", "N 21 P 17 K 17", "질소21 인산17 칼리17" 같은 글에서 성분 %를 뽑는다. 못 읽으면 null */
export function parseNpk(text: string | null | undefined): NPK | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ");
  const dash = t.match(/(\d{1,2}(?:\.\d)?)\s*-\s*(\d{1,2}(?:\.\d)?)\s*-\s*(\d{1,2}(?:\.\d)?)/);
  if (dash) return { n: +dash[1], p: +dash[2], k: +dash[3] };
  const pick = (re: RegExp) => {
    const m = t.match(re);
    return m ? +m[1] : NaN;
  };
  const n = pick(/(?:질소|N)[^\d]{0,6}(\d{1,2}(?:\.\d)?)/i);
  const p = pick(/(?:인산|P2O5|P)[^\d]{0,6}(\d{1,2}(?:\.\d)?)/i);
  const k = pick(/(?:칼리|가리|K2O|K)[^\d]{0,6}(\d{1,2}(?:\.\d)?)/i);
  if ([n, p, k].every(Number.isNaN)) return null;
  return { n: n || 0, p: p || 0, k: k || 0 };
}

/** 라벨의 "10a당 X kg"를 내 밭 크기에 맞춘다. 포대 무게를 알면 몇 포대인지도 */
export function scaleToField(per10aKg: number, pyeong: number, bagKg?: number | null) {
  const kg = per10aKg * unitsOf10a(pyeong);
  return {
    kg: round(kg),
    bags: bagKg && bagKg > 0 ? round(kg / bagKg) : null,
  };
}

/**
 * 표준 처방(성분 kg/10a)을 이 제품으로 채우려면 내 밭에 몇 kg이 드는가.
 * 질소를 기준으로 맞추고(질소가 없는 제품이면 칼리, 인산 순), 그때 들어가는 다른 성분도 함께 알려 준다.
 */
export function productForStd(std: NPK, product: NPK, pyeong: number, bagKg?: number | null) {
  const order: (keyof NPK)[] = ["n", "k", "p"];
  const key = order.find((x) => product[x] > 0 && std[x] > 0);
  if (!key) return null;
  const per10a = std[key] / (product[key] / 100); // 제품 kg/10a
  const field = scaleToField(per10a, pyeong, bagKg);
  const supplied = (x: keyof NPK) => round((per10a * product[x]) / 100);
  return {
    basis: key,
    per10aKg: round(per10a),
    ...field,
    supplied: { n: supplied("n"), p: supplied("p"), k: supplied("k") } as NPK,
  };
}

export const NPK_NAME: Record<keyof NPK, string> = { n: "질소", p: "인산", k: "칼리" };
