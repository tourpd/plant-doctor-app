// app/v2/lib/psisFetch.ts  (서버에서만 쓴다)
// 농촌진흥청 농약안전정보시스템(PSIS) OpenAPI "농약등록정보"(SVC01 목록)에서 줄을 받아
// 포토닥터가 이미 쓰는 OfficialRow 형식으로 바꾼다. 인증키는 Vercel 환경변수 PSIS_API_KEY 에만 둔다.
import type { OfficialRow } from "./official";

// 시험할 때만 PSIS_API_URL로 바꾼다
const ENDPOINT = process.env.PSIS_API_URL || "http://psis.rda.go.kr/openApi/service.do";
const PAGE = 50; // PSIS 한 번 최대 50건
const MAX_PAGES = 20; // 한 검색에 최대 1000건까지

export const PSIS_SOURCE = "농촌진흥청 농약안전정보시스템 농약등록정보";

export const hasPsisKey = (): boolean => Boolean(process.env.PSIS_API_KEY);

/** 포토닥터 검색 조건(공식 자료 필드) → PSIS 요청 변수 */
const PARAM: Record<string, string> = {
  C_BRAND_NM: "pestiBrandName",
  C_CROP_NM: "cropName",
  C_APLCN_DSINST_NM: "diseaseWeedName",
};

function decode(v: string): string {
  return v
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

/** 줄 묶음 이름을 몰라도 되게: 값이 든 태그를 차례로 읽다가 같은 태그가 다시 나오면 새 줄로 본다 */
export function parsePsisXml(xml: string): { rows: Record<string, string>[]; total: number | null; error: string | null } {
  const err = xml.match(/ERR_\d{3}/);
  const totalM = xml.match(/<totalCount>\s*(\d+)\s*<\/totalCount>/);
  const rows: Record<string, string>[] = [];
  let cur: Record<string, string> = {};
  const re = /<([A-Za-z][\w]*)>((?:<!\[CDATA\[[\s\S]*?\]\]>)|[^<]*)<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const [, tag, raw] = m;
    if (!/^(cropName|diseaseWeedName|useName|pestiKorName|pestiBrandName|compName|engName|indictSymbl|pestiCode|diseaseUseSeq|pestiUse|dilutUnit|useSuittime|useNum|cmpaItmNm|cropLrclNm)$/.test(tag)) continue;
    if (tag in cur) {
      rows.push(cur);
      cur = {};
    }
    cur[tag] = decode(raw);
  }
  if (Object.keys(cur).length > 0) rows.push(cur);
  return { rows, total: totalM ? Number(totalM[1]) : null, error: err && rows.length === 0 ? err[0] : null };
}

/** PSIS 한 줄 → OfficialRow */
export function psisToOfficial(r: Record<string, string>): OfficialRow {
  const dil = r.dilutUnit ?? "";
  return {
    C_BRAND_NM: r.pestiBrandName,
    C_CO_NM: r.compName,
    C_ITEM_NM: r.pestiKorName,
    A_PRPS_REGVL: r.useName,
    A_INTRCTN_MCHNSM_REGVL: r.indictSymbl,
    C_MIRDNT_CONT_REGVL: r.engName,
    C_CROP_NM: r.cropName,
    C_APLCN_DSINST_NM: r.diseaseWeedName,
    // "1,000배" 같은 희석배수와 "3kg/10a" 같은 10a당 사용량이 한 칸에 온다. 두 곳에 넣어 둘 다 읽히게 한다
    A_DLTN_MLTPL_REGVL: dil,
    C_USGQTY_REGVL: dil,
    C_USE_MTHD_REGVL: r.pestiUse,
    A_SAFE_USE_ERA_REGVL: r.useSuittime,
    A_SAFE_USE_NOFTM_REGVL: r.useNum,
    PSIS_PESTI_CODE: r.pestiCode,
    PSIS_USE_SEQ: r.diseaseUseSeq,
  };
}

const ERR_TEXT: Record<string, string> = {
  ERR_101: "인증키 없음",
  ERR_102: "관리자가 서비스를 중지함",
  ERR_103: "서비스코드 오류",
  ERR_104: "서비스 권한 없음",
  ERR_105: "인증받지 않은 도메인",
  ERR_201: "요청 변수 오류",
  ERR_901: "PSIS 서버 오류",
};

/** PSIS에서 조건에 맞는 줄을 모두(최대 1000건) 받아 온다 */
export async function fetchPsisRows(filters: Record<string, string>): Promise<OfficialRow[]> {
  const key = process.env.PSIS_API_KEY as string;
  const base = new URLSearchParams({ apiKey: key, serviceCode: "SVC01", serviceType: "AA001", displayCount: String(PAGE) });
  for (const [k, v] of Object.entries(filters)) {
    const p = PARAM[k];
    if (p && v) base.set(p, v);
  }
  // 설명서에 startPoint가 "몇 번째 줄부터"인지 "몇 쪽"인지 분명하지 않아, 겹치는 줄을 보고 스스로 맞춘다
  const get = async (start: number) => {
    const qs = new URLSearchParams(base);
    qs.set("startPoint", String(start));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${ENDPOINT}?${qs.toString()}`, { signal: ctrl.signal, cache: "no-store" });
      const r = parsePsisXml(await res.text());
      if (r.error) throw new Error(`PSIS 응답 ${r.error} ${ERR_TEXT[r.error] ?? ""}`.trim());
      return r;
    } finally {
      clearTimeout(timer);
    }
  };
  const id = (r: Record<string, string>) => `${r.pestiCode}|${r.diseaseUseSeq}|${r.cropName}|${r.diseaseWeedName}`;
  const seen = new Set<string>();
  const out: OfficialRow[] = [];
  const add = (rows: Record<string, string>[]) => {
    let fresh = 0;
    for (const r of rows) {
      const k = id(r);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(psisToOfficial(r));
      fresh++;
    }
    return fresh;
  };

  const first = await get(1);
  add(first.rows);
  if (first.rows.length < PAGE || (first.total !== null && out.length >= first.total)) return out;

  // 두 번째 요청: 쪽 번호로 보고 2를 넣어 본다. 1쪽과 거의 겹치면 "줄 번호" 방식이다
  const second = await get(2);
  const pageMode = add(second.rows) > PAGE / 2;
  const startOf = (i: number) => (pageMode ? i + 1 : i * PAGE + 1);
  const from = pageMode ? 2 : 1;
  if (first.total !== null) {
    // 전체 건수를 알면 남은 쪽을 6개씩 한꺼번에 받는다 (하나씩 받으면 20초 제한에 걸린다)
    const last = Math.min(MAX_PAGES, Math.ceil(first.total / PAGE));
    const idx: number[] = [];
    for (let i = from; i < last; i++) idx.push(i);
    for (let k = 0; k < idx.length; k += 6) {
      const got = await Promise.all(idx.slice(k, k + 6).map((i) => get(startOf(i))));
      for (const r of got) add(r.rows);
    }
  } else {
    for (let i = from; i < MAX_PAGES; i++) {
      const r = await get(startOf(i));
      if (r.rows.length === 0 || add(r.rows) === 0) break;
    }
  }
  return out;
}

/** 점검용: 첫 응답의 태그 이름·전체 건수만 본다 (값·열쇠는 내보내지 않는다) */
export async function psisProbe(filters: Record<string, string>): Promise<{ total: number | null; rows: number; tags: string[] }> {
  const qs = new URLSearchParams({ apiKey: process.env.PSIS_API_KEY as string, serviceCode: "SVC01", serviceType: "AA001", displayCount: String(PAGE), startPoint: "1" });
  for (const [k, v] of Object.entries(filters)) if (PARAM[k] && v) qs.set(PARAM[k], v);
  const res = await fetch(`${ENDPOINT}?${qs.toString()}`, { cache: "no-store" });
  const xml = await res.text();
  const r = parsePsisXml(xml);
  const tags = Array.from(new Set(Array.from(xml.matchAll(/<([A-Za-z][\w]*)[\s>]/g)).map((m) => m[1]))).slice(0, 60);
  return { total: r.total, rows: r.rows.length, tags };
}

const toxCache = new Map<string, { tox: string | null; fish: string | null }>();

/** 상세(SVC02)에서 인축독성·어독성을 읽는다. 실패하면 빈 값 (처방을 막지 않는다) */
export async function fetchPsisTox(pestiCode: string, useSeq: string): Promise<{ tox: string | null; fish: string | null }> {
  const hit = toxCache.get(pestiCode);
  if (hit) return hit;
  const qs = new URLSearchParams({ apiKey: process.env.PSIS_API_KEY as string, serviceCode: "SVC02", serviceType: "AA001", pestiCode, diseaseUseSeq: useSeq });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${ENDPOINT}?${qs.toString()}`, { signal: ctrl.signal, cache: "no-store" });
    const xml = await res.text();
    const pick = (tag: string) => {
      const m = xml.match(new RegExp(`<${tag}>((?:<!\\[CDATA\\[[\\s\\S]*?\\]\\]>)|[^<]*)</${tag}>`));
      const v = m ? decode(m[1]) : "";
      return v && v !== "-" ? v : null;
    };
    const out = { tox: pick("toxicName"), fish: pick("fishToxicGubun") };
    if (out.tox || out.fish) {
      if (toxCache.size > 2000) toxCache.clear();
      toxCache.set(pestiCode, out);
    }
    return out;
  } catch {
    return { tox: null, fish: null };
  } finally {
    clearTimeout(timer);
  }
}
