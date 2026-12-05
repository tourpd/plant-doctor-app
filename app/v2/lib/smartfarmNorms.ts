// 농진청 스마트팜 현장 농가 데이터(2020~2024, 시설채소 9품목)로 만든 "이 달 하우스 안 보통 환경" 기준표.
// 진단할 때 고온·저온·과습 같은 환경 원인과 곰팡이·세균병 위험을 가르는 근거로 쓴다.
// 자료: app/v2/data/smartfarmNorms.json (공공데이터포털 15108734 원본을 월별로 요약한 것)
import NORMS from "../data/smartfarmNorms.json";

type Row = number[] | null;
const DATA = (NORMS as unknown as { data: Record<string, Record<string, [Row, Row]>> }).data;

/** 농민이 적은 작물 이름 → 자료의 품목 이름 */
export function normItem(crop: string): string | null {
  const c = String(crop || "").replace(/\s/g, "");
  if (!c) return null;
  if (/방울|대추토마토|미니토마토/.test(c)) return "방울토마토";
  if (/토마토/.test(c)) return "완숙토마토";
  if (/파프리카|피망/.test(c)) return "파프리카";
  if (/오이/.test(c)) return "오이";
  if (/가지/.test(c)) return "가지";
  if (/국화/.test(c)) return "국화";
  if (/딸기/.test(c)) return "딸기";
  if (/참외/.test(c)) return "참외";
  if (/수박/.test(c)) return "수박";
  return null;
}

export type SmartfarmNorm = {
  item: string;
  month: number;
  farms: number;
  topFarms: number | null;
  text: string;
};

const range = (r: number[], i: number) => `${r[i]}~${r[i + 2]}(보통 ${r[i + 1]})`;

/** 시설 작물이면 이 달 현장 농가 하우스 안 환경 기준을 글로 돌려준다. 자료가 없으면 null */
export function smartfarmNorm(crop: string, month: number, farmType = ""): SmartfarmNorm | null {
  if (/노지|텃밭|베란다/.test(farmType)) return null; // 하우스 안 자료라 노지에는 맞지 않음
  const item = normItem(crop);
  if (!item) return null;
  const pair = DATA[item]?.[String(month)];
  if (!pair || !pair[0] || pair[0][0] < 5) return null; // 농가 5곳 미만이면 기준으로 약함
  const [all, top] = pair;
  const line = (r: number[]) =>
    `낮 최고 ${range(r, 1)}℃, 밤 최저 ${range(r, 4)}℃, 하루 평균 습도 ${range(r, 7)}%, 습도 90% 넘는 시간 하루 ${range(r, 10)}시간`;
  const text =
    `[농진청 스마트팜 현장 농가 ${item} ${month}월 하우스 안 환경 — 실제 측정값]\n` +
    `- 전체 ${all[0]}농가: ${line(all)}\n` +
    (top && top[0] >= 3 ? `- 면적당 출하량 상위 25% ${top[0]}농가: ${line(top)}\n` : "") +
    `읽는 법: 앞 숫자~뒤 숫자는 농가 10%~90% 범위. 범위 위쪽 끝을 넘는 고온이면 고온 장해, 밤 최저가 범위 아래면 저온 장해를 검토한다. ` +
    `습도 90% 넘는 시간이 하루 10시간을 넘는 철이면 잿빛곰팡이병·노균병·잎곰팡이병 같은 다습성 병을 환경 원인보다 먼저 검토한다.`;
  return { item, month, farms: all[0], topFarms: top ? top[0] : null, text };
}
