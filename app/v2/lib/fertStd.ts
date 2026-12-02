// app/v2/lib/fertStd.ts  (서버에서만 쓴다)
// 농촌진흥청 국립농업과학원 "작물별 비료 표준사용량 처방 정보" (공공데이터포털, 열쇠: DATA_GO_KR_KEY)
// 이용허락범위: 저작자표시-비영리-변경금지 → 숫자는 고치지 않고 출처를 붙여 그대로 보여 준다.
// 작물코드표가 따로 없어서, 처음 한 번 코드를 차례로 물어 "작물명 → 코드" 표를 만들어 둔다.
import type { FertStd, NPK } from "./fert";

const URL_BASE = "https://apis.data.go.kr/1390802/SoilEnviron/FrtlzrStdUse/getSoilFrtlzrQyList";
export const FERT_STD_SOURCE = "농촌진흥청 국립농업과학원 작물별 비료 표준사용량";
const MAX_CODE = 300;
const BATCH = 30;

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

// 서버가 살아 있는 동안 기억한다 (다시 켜지면 한 번 더 만든다)
let table: Map<string, string> | null = null;
let building: Promise<Map<string, string>> | null = null;
const byCode = new Map<string, FertStd>();

const norm = (v: string) => v.replace(/\s+|\(.*?\)/g, "");

async function codeTable(): Promise<Map<string, string>> {
  if (table) return table;
  if (!building) {
    building = (async () => {
      const m = new Map<string, string>();
      for (let s = 1; s <= MAX_CODE; s += BATCH) {
        const codes = Array.from({ length: BATCH }, (_, i) => String(s + i).padStart(5, "0"));
        const got = await Promise.all(codes.map(fetchCode));
        got.forEach((g, i) => {
          if (!g) return;
          byCode.set(codes[i], g);
          if (!m.has(norm(g.crop))) m.set(norm(g.crop), codes[i]);
        });
      }
      if (m.size > 0) table = m;
      building = null;
      return m;
    })();
  }
  return building;
}

export type FertStdResult =
  | { ok: true; std: FertStd; source: string }
  | { ok: false; code: "no-key" | "no-crop" | "not-found" };

/** 작물 이름으로 표준 처방을 찾는다. "고추" → 고추(노지) 등 이름이 든 첫 작물 */
export async function findFertStd(cropRaw: string): Promise<FertStdResult> {
  if (!hasFertKey()) return { ok: false, code: "no-key" };
  const crop = norm(cropRaw);
  if (crop.length < 1) return { ok: false, code: "no-crop" };
  const t = await codeTable();
  let code = t.get(crop);
  if (!code) {
    for (const [name, c] of t) {
      if (name.startsWith(crop) || crop.startsWith(name)) {
        code = c;
        break;
      }
    }
  }
  const std = code ? byCode.get(code) ?? (await fetchCode(code)) : null;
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
