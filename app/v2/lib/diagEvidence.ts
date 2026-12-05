// 농사일지 사진 진단 2단계: 1차 판정 뒤에 근거를 모아 다시 판정한다.
//  ① 농진청 전문가 상담 사례(실시간 + 저장 색인)  ② 농진청 병해충 도감(후보 병·해충 증상·발생 조건)
//  ③ 올해 병해충 예찰(내 지역)  ④ 진단 전 7일 기상청 날씨  ⑤ 스마트팜 현장 농가 하우스 환경 기준(시설 작물)
// 하나라도 실패하면 그것만 빼고 계속, 전부 실패하거나 시간이 넘으면 1차 판정을 그대로 쓴다.
import { findSimilarCases, fetchImageDataUrl, type ExpertCase } from "../../../lib/evidence/cases";
import { getWeather, type WeatherSummary } from "../../../lib/evidence/weather";
import { liveConsultCases, officialSheets, surveyNow, type SurveyNow } from "../../../lib/evidence/live";
import { applyWeatherGuard } from "../../../lib/evidence/verify";
import type { PestSheet } from "../../../lib/ncpms/client";
import { smartfarmNorm, type SmartfarmNorm } from "./smartfarmNorms";

export type V2Cause = { name: string; kind: string; confidence: number; why: string };

export type Gathered = {
  weather: WeatherSummary | null;
  cases: ExpertCase[];
  liveCount: number;
  sheets: PestSheet[];
  survey: SurveyNow | null;
  norm: SmartfarmNorm | null;
  errors: string[];
};

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

/** 근거 모으기 (최대 ms 안에 끝난 것만) */
export async function gatherEvidence(opts: {
  crop: string; region: string; farmType: string; causes: V2Cause[]; at: Date; ms?: number;
}): Promise<Gathered> {
  const { crop, region, farmType, causes, at } = opts;
  const ms = opts.ms ?? 12000;
  const errors: string[] = [];
  const live = process.env.NCPMS_LIVE !== "off" && !!process.env.NCPMS_API_KEY;
  const names = causes.map((c) => c.name);
  const query = `${crop} | 후보: ${causes.map((c) => `${c.name}(${c.why})`).join(", ")}`;
  const month = Number(new Date(at.getTime() + 9 * 3600e3).toISOString().slice(5, 7));
  const [liveCases, indexCases, sheets, survey, weather] = await Promise.all([
    live ? withTimeout(liveConsultCases(crop, query, 3, errors), ms, [] as ExpertCase[]) : Promise.resolve([] as ExpertCase[]),
    withTimeout(findSimilarCases(crop, query, 4), ms, [] as ExpertCase[]),
    live ? withTimeout(officialSheets(crop, names, errors), ms, [] as PestSheet[]) : Promise.resolve([] as PestSheet[]),
    live && region ? withTimeout(surveyNow(crop, region, at, errors), ms, null) : Promise.resolve(null),
    region ? withTimeout(getWeather(region, at), ms, null) : Promise.resolve(null),
  ]);
  const ids = new Set(liveCases.map((c) => Number(c.id)));
  const cases = [...liveCases, ...indexCases.filter((c) => !ids.has(Number(c.id)))].slice(0, 4);
  return {
    weather, cases, liveCount: liveCases.length, sheets, survey,
    norm: smartfarmNorm(crop, month, farmType), errors: errors.slice(0, 5),
  };
}

export const hasEvidence = (g: Gathered) => !!(g.weather || g.cases.length || g.sheets.length || g.survey || g.norm);

export const RECHECK_RULES = `
[2단계 재판정 — 근거로 다시 판정한다]
1. 농민 사진이 가장 중요하다. 근거는 사진과 맞을 때만 쓴다. 근거 때문에 사진에 없는 증상을 지어내지 않는다.
2. 전문가 상담 사례는 증상·사진이 농민 사진과 실제로 비슷할 때만 쓴다. 비슷하면 그 전문가 판정을 강하게 고려한다.
3. 날씨와 맞지 않는 환경 원인은 1순위로 하지 않는다 (최근 비가 왔으면 건조 피해 X, 낮 최고 28℃ 미만이면 일소·고온 X — 단 시설 하우스는 하우스 안 기준으로 본다).
4. 스마트팜 현장 농가 하우스 환경 기준이 있으면: 고온·저온·과습 같은 환경 원인을 그 범위와 비교해 판단한다. 습도 90% 넘는 시간이 긴 철이면 곰팡이·세균병을 먼저 본다. 이 기준은 그 달 보통 농가 값이지 이 농민 하우스 측정값이 아님을 잊지 않는다.
5. 농진청 도감 증상이 사진과 안 맞는 후보는 확률을 낮추고, 도감의 발생 조건(온도·습도)이 날씨·하우스 환경과 맞으면 근거로 쓴다.
6. 예찰에서 내 지역에 이번에 나온 병해충은 후보로 검토하되, 사진 증상이 없으면 1순위로 올리지 않는다.
7. 확신이 없으면 확률을 정직하게 낮추고 check 에 가를 방법을 쓴다. 한 원인을 70% 넘게 주려면 사진과 근거가 둘 다 맞아야 한다.
8. 각 원인의 why 끝에 쓴 근거를 짧게 괄호로 쓴다. 예: "(전문가 사례 2와 비슷)", "(최근 7일 비 35mm)", "(하우스 습도 기준상 다습한 철)", "(도감 증상 일치)", "(사진 근거만)".
9. 출력 JSON 형식은 1차와 같고, "evidence_used": ["전문가 사례", "날씨", "스마트팜 기준", "도감", "예찰"] 처럼 실제로 쓴 근거만 적는다.
`.trim();

/** 재판정에 넣을 글과 사례 사진 */
export async function evidencePrompt(g: Gathered, first: unknown, farmer: string) {
  const imgs: { n: number; url: string }[] = [];
  for (let i = 0; i < g.cases.length && imgs.length < 2; i++) {
    const src = g.cases[i].images?.[0];
    if (!src) continue;
    const d = await withTimeout(fetchImageDataUrl(src), 4000, null);
    if (d) imgs.push({ n: i + 1, url: d });
  }
  const caseText = g.cases
    .map((c, i) =>
      `[사례 ${i + 1}] ${c.crop} · ${c.sido} ${c.sigungu} · ${c.month}${imgs.some((x) => x.n === i + 1) ? " · (사진 첨부)" : ""}\n` +
      `  농민 증상: ${String(c.symptom || "").slice(0, 180)}\n  전문가 판정: ${c.category || "-"} / ${c.pest || "-"}\n  전문가 소견: ${String(c.opinion || "").slice(0, 240)}`
    )
    .join("\n");
  const text =
    `[농민 정보] ${farmer}\n\n` +
    `[1차 판정]\n${JSON.stringify(first)}\n\n` +
    `[진단 전 7일 날씨(기상청)]\n${g.weather ? g.weather.text : "자료 없음"}\n\n` +
    `${g.norm ? g.norm.text : "[스마트팜 현장 농가 하우스 환경 기준]\n해당 없음(노지이거나 자료 없는 작물)"}\n\n` +
    `[비슷한 농진청 전문가 상담 사례]\n${caseText || "없음"}\n\n` +
    `[농진청 병해충 도감 — 1차 후보]\n${g.sheets.map((d) => `${d.kind} ${d.name}(${d.crop}): 증상 ${String(d.symptoms || "").slice(0, 200)} / 발생 조건 ${String(d.condition || "").slice(0, 120)}`).join("\n") || "없음"}\n\n` +
    `[농진청 병해충 예찰 — 올해 최근 회차]\n${g.survey ? g.survey.text : "자료 없음"}\n\n` +
    `처음 사진(들)은 농민 사진이다. 그 뒤 사진은 순서대로 ${imgs.map((x) => `사례 ${x.n}`).join(", ") || "없음"}의 사진이다.\n위 근거로 다시 판정해 JSON으로만 답하라.`;
  return { text, caseImages: imgs.map((x) => x.url) };
}

/** 날씨와 안 맞는 환경 원인을 서버에서 내림 (AI가 규칙을 무시해도) */
export function weatherGuard(causes: V2Cause[], g: Gathered): { causes: V2Cause[]; notes: string[] } {
  // 하우스 작물은 바깥 날씨로 고온·건조를 막지 않는다 (하우스 안은 다름)
  if (!g.weather || g.norm) return { causes, notes: [] };
  const obj: { possible_causes: (V2Cause & { probability: number })[] } = {
    possible_causes: causes.map((c) => ({ ...c, probability: c.confidence })),
  };
  const notes = applyWeatherGuard(obj, g.weather);
  return { causes: obj.possible_causes.map(({ probability, ...c }) => ({ ...c, confidence: probability })), notes };
}

/** 화면에 보여 줄 근거 요약 */
export function evidenceSummary(g: Gathered, used: string[], notes: string[]) {
  const list: string[] = [];
  if (g.cases.length) list.push(`농진청 전문가 상담 사례 ${g.cases.length}건${g.liveCount ? `(실시간 ${g.liveCount}건)` : ""}`);
  if (g.sheets.length) list.push(`농진청 병해충 도감: ${g.sheets.map((s) => s.name).join(", ")}`);
  if (g.survey) list.push(`올해 병해충 예찰 ${g.survey.round}`);
  if (g.weather) list.push(`기상청 최근 7일 날씨(${g.weather.station})`);
  if (g.norm) list.push(`스마트팜 현장 ${g.norm.farms}농가 ${g.norm.month}월 하우스 환경 기준(${g.norm.item})`);
  return { sources: list, used: used.slice(0, 6), notes: notes.slice(0, 3) };
}
