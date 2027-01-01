// app/v2/lib/organicFetch.ts  (서버에서만 쓴다)
// 농식품 빅데이터 클라우드의 "유기농업 자재 정보"(API000000046, 국립농산물품질관리원 공시·품질인증 유기농업자재)를
// 상표명·적용병해충으로 찾아, 다른 공식 자료와 같은 줄(OfficialRow) 모양으로 바꾼다.
// 열쇠는 같은 계정의 MAFRA_API_KEY를 쓴다 (승인 8종이 한 열쇠).
import type { OfficialRow } from "./official";
import { isMafraDown, markMafraDown, markMafraUp } from "./mafraHealth";

export const ORGANIC_SOURCE = "국립농산물품질관리원 유기농업 자재 정보";
const ENDPOINT = process.env.MAFRA_API_URL || "https://ax.mafra.go.kr/portal/apiRequest";
const API_NO = "API000000046";
const TIMEOUT_MS = 5000; // 같은 서버가 응답하지 않으면 5초에서 끊는다

type OrganicRaw = {
  BRAND_NM?: string; // 상표명
  MTRLS_NM?: string; // 자재명 (예: 식물성오일+식물추출물)
  CROP_NM?: string;
  APLCN_DSINST_NM?: string; // 적용 병해충
  CO_NM?: string;
  ONTC_NO_REGVL?: string; // 공시번호
  VLD_PERD_REGVL?: string; // 유효기간
  DSGN_STAT_REGVL?: string; // 공시 / 품질인증
  MIRDNT_CONT_REGVL?: string; // 주성분 함량
  EFCT_SPR_REGVL?: string; // 효과 구분 (농약효과 / 비료효과 …)
  USE_PPRTM_REGVL?: string; // 사용 적기
  USGQTY_REGVL?: string; // 사용량 (예: 1000배 희석)
  USE_MTHD_REGVL?: string; // 사용 방법
  USE_YN?: string;
};

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function organicToRow(r: OrganicRaw): OfficialRow {
  const qty = s(r.USGQTY_REGVL);
  const dil = qty.match(/[\d,]+\s*배/);
  return {
    C_BRAND_NM: s(r.BRAND_NM),
    C_CO_NM: s(r.CO_NM),
    C_ITEM_NM: s(r.MTRLS_NM),
    C_AGCHM_SE_NM: "유기농자재",
    C_MIRDNT_CONT_REGVL: s(r.MIRDNT_CONT_REGVL),
    C_CROP_NM: s(r.CROP_NM),
    C_APLCN_DSINST_NM: s(r.APLCN_DSINST_NM),
    A_DLTN_MLTPL_REGVL: dil ? dil[0].replace(/\s+/g, "") : "",
    C_USGQTY_REGVL: qty,
    C_USE_PPRTM_REGVL: s(r.USE_PPRTM_REGVL),
    C_USE_MTHD_REGVL: s(r.USE_MTHD_REGVL),
  };
}

/** BRAND_NM / APLCN_DSINST_NM / CO_NM 으로 찾는다. 사용 중지(USE_YN=N) 줄은 뺀다 */
export async function fetchOrganicRows(filters: { BRAND_NM?: string; APLCN_DSINST_NM?: string }): Promise<OfficialRow[]> {
  const key = process.env.MAFRA_API_KEY;
  if (!key) return [];
  if (isMafraDown()) return [];
  const query = Object.entries(filters)
    .filter(([, v]) => v)
    .map(([k, v]) => `&${k}=${encodeURIComponent(v as string)}`)
    .join("");
  const url = `${ENDPOINT}?apiNo=${API_NO}&apiKey=${encodeURIComponent(key)}&startIndex=0&endIndex=1000${query}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    const json = (await res.json()) as { header?: unknown; body?: { items?: OrganicRaw[] | null } };
    const head = json?.header;
    if (typeof head === "object" && head !== null) {
      const h = head as { rspdCd?: string; rspdMsgCn?: string };
      throw new Error(`유기농업자재 자료 응답 ${h.rspdCd ?? ""} ${h.rspdMsgCn ?? ""}`.trim());
    }
    const items = Array.isArray(json?.body?.items) ? json.body.items : [];
    markMafraUp();
    return items.filter((r) => s(r.USE_YN).toUpperCase() !== "N").map(organicToRow);
  } catch (e) {
    markMafraDown();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
