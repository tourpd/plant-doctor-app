// app/v2/lib/officialFetch.ts  (서버에서만 쓴다)
// 농식품 빅데이터 클라우드의 "병해충별 자재 정보"를 상표명으로 찾는다.
// 인증키는 Vercel 환경변수 MAFRA_API_KEY 에만 둔다. PSIS_API_KEY가 있으면 PSIS(농촌진흥청 전체 등록부)를 먼저 쓴다.
import { findMakerForTarget, findMakerProducts } from "./makerProducts";
import { cleanProductKey, isPesticideCategory } from "./productKey";
import { findLearned, logMiss } from "./learned";
import { matchUseIndex } from "./logic";
import { cropMatch, registeredCropNames } from "./crop";
import { OFFICIAL_SOURCE, rowsToProducts } from "./official";
import { PSIS_SOURCE, fetchPsisRows, fetchPsisTox, hasPsisKey } from "./psisFetch";
import { ORGANIC_SOURCE, fetchOrganicRows } from "./organicFetch";
import { isMafraDown, markMafraDown, markMafraUp } from "./mafraHealth";

/** 공식 등록 자료 열쇠가 하나라도 있는지. PSIS(전체 등록부)가 있으면 그것을 먼저 쓴다 */
export const hasOfficialKey = (): boolean => hasPsisKey() || Boolean(process.env.MAFRA_API_KEY);
export const officialSource = (): string => (hasPsisKey() ? PSIS_SOURCE : OFFICIAL_SOURCE);
import type { OfficialProduct, OfficialRow } from "./official";

// 시험할 때만 MAFRA_API_URL로 바꾼다
const ENDPOINT = process.env.MAFRA_API_URL || "https://ax.mafra.go.kr/portal/apiRequest";
const API_NO = "API000000070";
const TTL_MS = 6 * 60 * 60 * 1000; // 등록 자료는 자주 바뀌지 않아 6시간 기억해 둔다
const MAFRA_TIMEOUT_MS = 5000; // PSIS에 없을 때만 보는 보조 자료. 5초 안에 답이 없으면 건너뛴다 (화면이 20초 제한 안에 끝나게)
const cache = new Map<string, { at: number; rows: OfficialRow[] }>();
const fromMafra = new Set<string>(); // PSIS에 없어 예전 자료에서 찾은 검색
const fromOrganic = new Set<string>(); // 위 두 자료에 없어 유기농업 자재 정보에서 찾은 검색

export type OfficialResult =
  | { ok: true; products: OfficialProduct[]; source?: string }
  | { ok: false; code: "no-key" | "bad-name" | "upstream"; detail?: string };

/** 검색어 정리: 줄바꿈·기호를 빼고 30자까지 */
export function cleanName(v: string): string {
  return v.replace(/[\r\n\t]/g, " ").replace(/[^0-9A-Za-z가-힣ㄱ-ㅎ\s\-+.]/g, "").trim().slice(0, 30);
}

function rememberRows(cacheKey: string, rows: OfficialRow[]): OfficialRow[] {
  if (cache.size > 300) cache.clear();
  cache.set(cacheKey, { at: Date.now(), rows });
  return rows;
}

/** 자료 서버에 걸러 찾기 조건(필드=값)을 넣어 줄을 받아 온다. 같은 조건은 6시간 기억 */
async function fetchRowsBy(filters: Record<string, string>): Promise<OfficialRow[]> {
  const cacheKey = JSON.stringify(filters);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;
  const viaPsis = hasPsisKey();
  if (viaPsis) {
    // 주 자료(PSIS)가 실패하면 그대로 올린다 — 이건 진짜 장애다
    const rows = await fetchPsisRows(filters);
    // PSIS는 농약만 있다. 유기농업자재(싹쓰리충 골드 등)는 예전 자료(병해충별 자재 정보)에 있으므로, 없으면 거기서 한 번 더 찾는다
    if (rows.length > 0 || !process.env.MAFRA_API_KEY || isMafraDown()) return rememberRows(cacheKey, rows);
  }
  const key = process.env.MAFRA_API_KEY as string;
  const query = Object.entries(filters)
    .map(([k, v]) => `&${k}=${encodeURIComponent(v)}`)
    .join("");
  const url = `${ENDPOINT}?apiNo=${API_NO}&apiKey=${encodeURIComponent(key)}&startIndex=0&endIndex=1000${query}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), MAFRA_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    const json = (await res.json()) as {
      header?: unknown;
      body?: { items?: OfficialRow[] | null };
    };
    const head = json?.header;
    if (typeof head === "object" && head !== null) {
      const h = head as { rspdCd?: string; rspdMsgCn?: string };
      throw new Error(`자료 서버 응답 ${h.rspdCd ?? ""} ${h.rspdMsgCn ?? ""}`.trim());
    }
    const rows = Array.isArray(json?.body?.items) ? json.body.items : [];
    markMafraUp();
    if (viaPsis) fromMafra.add(cacheKey);
    return rememberRows(cacheKey, rows);
  } catch (e) {
    if (viaPsis) {
      // PSIS는 답했고 그 안에 없던 이름인데 보조 자료가 응답하지 않았다. 이건 장애가 아니라 '자료에 없는 이름'이다.
      // 빈 목록으로 돌려주어 화면이 502 대신 '뒷면 사용법 표를 찍어 주세요'로 안내하게 한다.
      markMafraDown();
      return [];
    }
    throw e; // PSIS 열쇠가 없어 이 자료가 유일한 자료일 때는 장애를 그대로 올린다
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRows(name: string): Promise<OfficialRow[]> {
  const rows = await fetchRowsBy({ C_BRAND_NM: name });
  // 보조 자료가 방금 응답하지 않았으면 유기농업 자재 정보도 같은 서버라 건너뛴다
  if (rows.length > 0 || !process.env.MAFRA_API_KEY || isMafraDown()) return rows;
  // 농약 등록부·병해충별 자재 정보에 없으면 유기농업 자재 정보(공시·품질인증 자재 전체)에서 한 번 더 찾는다
  const cacheKey = JSON.stringify({ ORGANIC: name });
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;
  const org = await fetchOrganicRows({ BRAND_NM: name }).catch(() => [] as OfficialRow[]);
  if (cache.size > 300) cache.clear();
  cache.set(cacheKey, { at: Date.now(), rows: org });
  if (org.length > 0) fromOrganic.add(JSON.stringify({ C_BRAND_NM: name }));
  return org;
}

/** 그 상표 검색이 실제로 어느 자료에서 나왔는지 (출처 표시용) */
export function sourceOfName(name: string): string {
  const k = JSON.stringify({ C_BRAND_NM: name });
  if (fromOrganic.has(k)) return ORGANIC_SOURCE;
  return fromMafra.has(k) ? OFFICIAL_SOURCE : officialSource();
}

/** 상표명(일부만 넣어도 됨)으로 공식 등록 제품을 찾는다 */
export async function findOfficial(rawName: string, crop = ""): Promise<OfficialResult> {
  // 영양제·비료처럼 공식 등록 자료에 없는 제품은 제조사 자료에서 먼저 찾는다 (열쇠가 없어도 된다)
  // "도프 아미65 500ml"처럼 용량·제조사명이 붙어 와도 이름만 남긴 열쇠로 찾는다
  const maker = findMakerProducts(cleanProductKey(rawName), crop);
  if (maker.length > 0) return { ok: true, products: maker };
  if (!hasOfficialKey()) return { ok: false, code: "no-key" };
  const name = cleanName(rawName).replace(/\s+/g, "");
  if (name.length < 2) return { ok: false, code: "bad-name" };
  try {
    let rows = await fetchRows(name);
    // 띄어 쓴 상표("싹쓰리충 골드")는 붙여 쓴 말로는 안 나오므로 원래 띄어쓰기로 한 번 더 찾는다
    const spaced = cleanName(rawName).replace(/\s+/g, " ");
    if (rows.length === 0 && spaced !== name) rows = await fetchRows(spaced);
    // "다이센엠45 500g"처럼 용량·제조사명이 붙어 와도 그 이름이 나오도록 한 번 더
    const qKey = cleanProductKey(rawName);
    if (rows.length === 0 && qKey.length >= 2 && qKey !== name && qKey !== spaced.replace(/\s+/g, "")) rows = await fetchRows(qKey);
    const products = rowsToProducts(rows, crop);
    if (products.length === 0) {
      // 나라 자료에 없는 비료·영양제·농자재: 누가 뒷면을 한 번 찍어 둔 제품이면 그 내용을 쓴다. 없으면 '못 찾은 이름' 장부에 적는다
      const learned = await findLearned(rawName, crop);
      if (learned.length > 0) return { ok: true, products: learned, source: "라벨에서 읽은 내용" };
      await logMiss(cleanName(rawName), crop);
      return { ok: true, products: [] };
    }
    // 이름이 똑같은 제품을 먼저 (용량·제조사명·띄어쓰기를 뗀 열쇠로 비교)
    const same = (p: OfficialProduct) => {
      const pk = cleanProductKey(p.product_name, p.maker);
      return pk === qKey;
    };
    // 농약은 여기서 더 느슨하게 붙이지 않는다. 비농약(영양제·비료·유기농업자재)만
    // 정리된 이름이 서로를 포함할 때 앞쪽으로 올린다 (후보가 여럿이면 화면에서 고른다)
    const near = (p: OfficialProduct) => {
      if (isPesticideCategory(p.category)) return false;
      const pk = cleanProductKey(p.product_name, p.maker);
      return pk.length >= 2 && qKey.length >= 2 && (pk.includes(qKey) || qKey.includes(pk));
    };
    products.sort((a, b) => Number(same(b)) - Number(same(a)) || Number(near(b)) - Number(near(a)));
    return { ok: true, products, source: [sourceOfName(name), sourceOfName(spaced)].find((x) => x !== officialSource()) ?? officialSource() };
  } catch (e) {
    const msg = String((e as { message?: string })?.message ?? e);
    return { ok: false, code: "upstream", detail: msg.replace(/apiKey=[^&\s]+/gi, "apiKey=***").slice(0, 160) };
  }
}

/** 진단에서 나온 병해충 이름을 자료 검색어로 다듬는다 ("고추 탄저병(Colletotrichum)" → "탄저병") */
export function cleanTarget(raw: string, crop = ""): string {
  let v = raw.replace(/\(.*?\)/g, " ").replace(/[^가-힣0-9\s]/g, " ");
  if (crop) v = v.replace(new RegExp(crop.replace(/\s+/g, ""), "g"), " ");
  v = v.replace(/\s+/g, "").replace(/(의심|추정|가능성)$/, "");
  return v.slice(0, 20);
}

export type TargetResult =
  | { ok: true; target: string; products: OfficialProduct[] }
  | { ok: false; code: "no-key" | "bad-name" | "upstream"; detail?: string; products: OfficialProduct[] };

/**
 * 내 작물 + 병해충 이름으로 "등록된 약"을 찾는다 (사진 진단의 처방용).
 * 제품마다 my_use_index를 그 병해충 줄에 맞춰 둔다.
 */
export async function findForTarget(crop: string, rawTarget: string): Promise<TargetResult> {
  const target = cleanTarget(rawTarget, crop);
  const c = crop.replace(/\s+/g, "");
  // 제조사 자료(도프 등)는 열쇠 없이도 찾는다
  const maker = findMakerForTarget(crop, target);
  if (target.length < 2 || c.length < 1) return { ok: false, code: "bad-name", products: maker };
  if (!hasOfficialKey()) return { ok: false, code: "no-key", products: maker };
  try {
    // PSIS의 작물 조건은 "포함" 검색이라 '딸기'로 물으면 '산딸기' 줄이, '고추'로 물으면 '단고추류' 줄이,
    // '파'로 물으면 '양파·쪽파' 줄이 함께 온다. 그래서 받은 뒤 내 작물과 정확히 같은 줄만 남긴다 (PLS 안전).
    // 농민이 쓰는 별칭(파프리카·대파 …)은 등록 자료의 이름(단고추류·파)으로 묻는다.
    const asked = registeredCropNames(crop);
    const lists = await Promise.all(
      asked.map((n) => fetchRowsBy({ C_CROP_NM: n.replace(/\s+/g, ""), C_APLCN_DSINST_NM: target }).catch(() => [] as OfficialRow[]))
    );
    const seenRow = new Set<string>();
    const official = lists.flat().filter((r) => {
      if (!cropMatch(r.C_CROP_NM ?? "", crop)) return false;
      const k = [
        r.PSIS_PESTI_CODE ?? "",
        r.PSIS_USE_SEQ ?? "",
        r.C_BRAND_NM ?? "",
        r.C_CROP_NM ?? "",
        r.C_APLCN_DSINST_NM ?? "",
        r.A_DLTN_MLTPL_REGVL ?? "",
        r.C_USE_MTHD_REGVL ?? "",
      ].join("|");
      if (seenRow.has(k)) return false;
      seenRow.add(k);
      return true;
    });
    // 유기농업 자재 정보에서도 같은 병해충에 등록된 자재를 찾아 붙인다 (이 자료는 작물로 걸러 찾지 못해 받은 뒤 거른다)
    const organic = process.env.MAFRA_API_KEY
      ? (await fetchOrganicRows({ APLCN_DSINST_NM: target }).catch(() => [] as OfficialRow[])).filter((r) => {
          const rc = (r.C_CROP_NM ?? "").replace(/\s+/g, "");
          return !rc || cropMatch(rc, crop) || /작물|공통/.test(rc);
        })
      : [];
    const have = new Set(official.map((r) => (r.C_BRAND_NM ?? "").replace(/\s+/g, "")));
    const rows = [...official, ...organic.filter((r) => !have.has((r.C_BRAND_NM ?? "").replace(/\s+/g, "")))];
    const products = rowsToProducts(rows, crop)
      .map((p) => {
        const i = p.uses.findIndex((u) => matchUseIndex([u], crop) === 0 && (u.target ?? "").replace(/\s+/g, "").includes(target));
        return { ...p, my_use_index: i >= 0 ? i : p.my_use_index };
      })
      // 내 작물에 정확히 등록된 사용 줄이 없는 약은 후보에서 뺀다 (다른 작물의 사용법을 내 것으로 보여 주지 않는다)
      .filter((p) => p.my_use_index !== null);
    return { ok: true, target, products: [...maker, ...products] };
  } catch (e) {
    const msg = String((e as { message?: string })?.message ?? e);
    return {
      ok: false,
      code: "upstream",
      detail: msg.replace(/apiKey=[^&\s]+/gi, "apiKey=***").slice(0, 160),
      products: maker,
    };
  }
}

/** 화면에 보일 몇 개 제품에만 인축독성·어독성을 채운다 (PSIS 목록에는 독성이 없어 상세를 따로 읽는다) */
export async function withTox(products: OfficialProduct[]): Promise<OfficialProduct[]> {
  if (!hasPsisKey()) return products;
  return Promise.all(
    products.map(async (p) => {
      if (!p.detail_key || /독성/.test(p.summary.caution ?? "")) return p;
      const t = await fetchPsisTox(p.detail_key.code, p.detail_key.seq);
      const text = [t.tox && `인축독성 ${t.tox}`, t.fish && `어독성 ${t.fish}`].filter(Boolean).join(", ");
      if (!text) return p;
      return { ...p, summary: { ...p.summary, caution: [p.summary.caution, text].filter(Boolean).join(" · ") } };
    })
  );
}
