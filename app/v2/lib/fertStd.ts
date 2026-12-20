// app/v2/lib/fertStd.ts  (서버에서만 쓴다)
// 농촌진흥청 국립농업과학원 "작물별 비료 표준사용량 처방 정보" (공공데이터포털, 열쇠: DATA_GO_KR_KEY)
// 이용허락범위: 저작자표시-비영리-변경금지 → 숫자는 고치지 않고 출처를 붙여 그대로 보여 준다.
// 작물코드표는 공식 기술명세서(비료표준 작물 코드표, 302개)에서 옮겨 fertCrops.json에 둔다.
import type { FertStd, NPK } from "./fert";

const URL_BASE = "https://apis.data.go.kr/1390802/SoilEnviron/FrtlzrStdUse/getSoilFrtlzrQyList";
export const FERT_STD_SOURCE = "농촌진흥청 국립농업과학원 작물별 비료 표준사용량";
const MAX_CODE = 300;

export const hasFertKey = (): boolean => !!process.env.DATA_GO_KR_KEY;

const tag = (body: string, name: string): string | null => {
  const x = body.match(new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`));
  if (x) return x[1];
  const j = body.match(new RegExp(`"${name}"\\s*:\\s*"?([^",}]*)`));
  return j ? j[1].trim() : null;
};
const num = (v: string | null): number => {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? n : 0;
};

async function fetchCode(code: string): Promise<FertStd | null> {
  const key = process.env.DATA_GO_KR_KEY ?? "";
  const url = `${URL_BASE}?serviceKey=${encodeURIComponent(key)}&fstd_Crop_Code=${code}`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    const body = await r.text();
    const crop = tag(body, "fstd_Crop_Nm");
    if (!crop) return null;
    const pre: NPK = { n: num(tag(body, "pre_Fert_N")), p: num(tag(body, "pre_Fert_P")), k: num(tag(body, "pre_Fert_K")) };
    const post: NPK = { n: num(tag(body, "post_Fert_N")), p: num(tag(body, "post_Fert_P")), k: num(tag(body, "post_Fert_K")) };
    return { crop, pre, post };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// 작물명 → 코드 표는 한 번 만들어 파일로 둔다 (하루 호출 한도 1,000회를 아끼려고, 찾을 때마다 훑지 않는다)
import CROPS from "../data/fertCrops.json";
const byCode = new Map<string, FertStd>();
const norm = (v: string) => v.replace(/\s+|\(.*?\)/g, "");
/** 작물 이름 → 코드. 과수처럼 나이별로 여럿이면 다 자란 나무(비옥지·온주·비화산 유자 기준) 것을 고른다 */
export function pickCode(crop: string): string | undefined {
  const all = Object.entries(CROPS as Record<string, string>);
  let cands = all.filter(([, n]) => norm(n) === crop);
  if (!cands.length) cands = all.filter(([, n]) => norm(n).startsWith(crop));
  if (!cands.length) cands = all.filter(([, n]) => crop.startsWith(norm(n)) && norm(n).length >= 2);
  if (!cands.length) return undefined;
  if (cands.length === 1) return cands[0][0];
  const tree = cands.some(([, n]) => /년/.test(n));
  if (!tree) return cands[0][0];
  const good = cands.filter(([, n]) => !/척박지|만감|유자\(화산/.test(n));
  return (good.length ? good : cands)[(good.length ? good : cands).length - 1][0];
}
function codeTable(): Map<string, string> {
  const m = new Map<string, string>();
  for (const [code, name] of Object.entries(CROPS as Record<string, string>)) if (!m.has(norm(name))) m.set(norm(name), code);
  return m;
}

/** 관리용: 코드를 천천히 훑어 작물표를 만든다 (빈 코드가 연달아 40개면 멈춤). 결과를 fertCrops.json에 넣는다 */
export async function buildCropList(from = 1, to = MAX_CODE): Promise<{ list: Record<string, string>; last: string; stopped: string }> {
  const list: Record<string, string> = {};
  let miss = 0;
  let last = "";
  for (let s = from; s <= to; s += 5) {
    const codes = Array.from({ length: 5 }, (_, i) => String(s + i).padStart(5, "0"));
    const got = await Promise.all(codes.map(fetchCode));
    for (let i = 0; i < codes.length; i++) {
      last = codes[i];
      if (got[i]) {
        list[codes[i]] = got[i]!.crop;
        miss = 0;
      } else miss++;
    }
    if (miss >= 40) return { list, last, stopped: "empty-run" };
  }
  return { list, last, stopped: "end" };
}

export type FertStdResult =
  | { ok: true; std: FertStd; source: string }
  | { ok: false; code: "no-key" | "no-crop" | "not-found" };

/** 작물 이름으로 표준 처방을 찾는다. "고추" → 고추(노지) 등 이름이 든 첫 작물 */
export async function findFertStd(cropRaw: string): Promise<FertStdResult> {
  if (!hasFertKey()) return { ok: false, code: "no-key" };
  const crop = ({ 파: "대파", 쪽파: "쪽파" } as Record<string, string>)[norm(cropRaw)] ?? norm(cropRaw);
  if (crop.length < 1) return { ok: false, code: "no-crop" };
  const code = pickCode(crop);
  const std = code ? byCode.get(code) ?? (await fetchCode(code)) : null;
  if (code && std) byCode.set(code, std);
  return std ? { ok: true, std, source: FERT_STD_SOURCE } : { ok: false, code: "not-found" };
}

/** 점검용: 코드 하나의 원문 앞부분 (열쇠는 가린다) */
export async function fertProbe(code = "00001"): Promise<string> {
  const key = process.env.DATA_GO_KR_KEY ?? "";
  try {
    const r = await fetch(`${URL_BASE}?serviceKey=${encodeURIComponent(key)}&fstd_Crop_Code=${code}`, { cache: "no-store" });
    return `${r.status} ${(await r.text()).slice(0, 400)}`.replace(key, "***");
  } catch (e) {
    return `error ${String((e as Error)?.message ?? e).slice(0, 160)}`;
  }
}

// ── 지번(PNU)별 비료사용처방 V2 (토양검정을 받은 필지만 나온다) ──
const PRSC_BASE = "https://apis.data.go.kr/1390802/SoilEnviron_FrtlzrUse_V2";
/** 점검용: 지번코드·작물코드로 처방 원문 앞부분 (열쇠는 가린다) */
export async function prscProbe(pnu: string, crop: string, v1 = false): Promise<string> {
  const key = process.env.DATA_GO_KR_KEY ?? "";
  const fn = crop === "00000" ? "getSoilFrtlzrExamRiceInfo" : "getSoilFrtlzrExamInfo";
  const extra = crop === "00000" ? "&rice_Qlt_Code=1" : "";
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`${v1 ? "https://apis.data.go.kr/1390802/SoilEnviron/FrtlzrUse" : PRSC_BASE}/${fn}?serviceKey=${encodeURIComponent(key)}&PNU_Code=${pnu}&crop_Code=${crop}${extra}`, { cache: "no-store", signal: ctl.signal });
    return `${r.status} ${(await r.text()).slice(0, 1200)}`.replace(key, "***");
  } catch (e) {
    return `error ${String((e as Error)?.message ?? e).slice(0, 160)}`;
  } finally {
    clearTimeout(t);
  }
}
