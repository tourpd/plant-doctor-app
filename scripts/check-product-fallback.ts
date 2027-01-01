// scripts/check-product-fallback.ts
// 회귀 시험: 제품 이름 검색이 보조 자료(농식품 빅데이터 클라우드) 장애에 502로 멈추지 않고
// "자료에 없는 이름"으로 돌아가, 화면이 '뒷면 사용법 표를 찍어 주세요'로 안내하게 한다 (2027-01-02).
//  ① PSIS에 없고 보조 자료가 응답하지 않으면 → ok:true · products:[] (upstream 아님)
//  ② 한 번 실패하면 2분 동안은 보조 자료를 다시 부르지 않는다 (다음 검색은 기다리지 않는다)
//  ③ 보조 자료가 답하면 그대로 그 자료에서 찾는다 (싹쓰리테스트)
//  ④ PSIS 자체가 실패하면 그건 진짜 장애다 → ok:false · upstream
//  ⑤ PSIS 열쇠가 없고 보조 자료마저 실패하면 → ok:false · upstream
//  ⑥ 보조 자료가 응답 없이 멈춰 있으면 5초에 끊고 → ok:true · products:[]
// 실행(예):
//   node node_modules/typescript/bin/tsc scripts/check-product-fallback.ts --outDir <임시폴더> --module commonjs --target es2020 \
//     --esModuleInterop --skipLibCheck --moduleResolution node --resolveJsonModule --strict false
//   node <임시폴더>/scripts/check-product-fallback.js
import { OFFICIAL_SOURCE } from "../app/v2/lib/official";

let failures = 0;
let total = 0;
function check(name: string, cond: boolean, detail = "") {
  total++;
  if (cond) console.log("PASS ", name);
  else {
    failures++;
    console.log("FAIL ", name, detail);
  }
}

type Mode = "abort" | "hang" | "ok";
let mafraMode: Mode = "abort";
let psisFail = false;
let psisCalls = 0;
let mafraCalls = 0;
let organicCalls = 0;

type PRow = { code: string; seq: string; crop: string; target: string; brand: string; comp?: string; item?: string; use?: string; dil?: string; era?: string; num?: string };
const PSIS: PRow[] = [{ code: "TM001", seq: "1", crop: "마늘", target: "녹병", brand: "다코닐", comp: "(주)경농", item: "클로로탈로닐", use: "살균제", dil: "1,000배", era: "수확 7일 전까지", num: "3회 이하" }];

function psisXml(rows: PRow[]): string {
  const items = rows
    .map(
      (r) =>
        `<item><pestiCode>${r.code}</pestiCode><diseaseUseSeq>${r.seq}</diseaseUseSeq><cropName>${r.crop}</cropName>` +
        `<diseaseWeedName>${r.target}</diseaseWeedName><pestiBrandName>${r.brand}</pestiBrandName><compName>${r.comp ?? "테스트농약(주)"}</compName>` +
        `<pestiKorName>${r.item ?? "테스트약"}</pestiKorName><engName>${r.item ?? "테스트약"}</engName><useName>${r.use ?? "살균제"}</useName>` +
        `<indictSymbl>M3</indictSymbl><dilutUnit>${r.dil ?? "1,000배"}</dilutUnit><pestiUse>발병 초부터 경엽처리</pestiUse>` +
        `<useSuittime>${r.era ?? "수확 7일 전까지"}</useSuittime><useNum>${r.num ?? "3회 이하"}</useNum></item>`
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><response><totalCount>${rows.length}</totalCount><body><list>${items}</list></body></response>`;
}
const EMPTY_XML = `<?xml version="1.0" encoding="UTF-8"?><response><totalCount>0</totalCount><body><list></list></body></response>`;

// 옛 "병해충별 자재 정보"(API000000070)가 돌려주는 한 줄 — 유기농업자재 '싹쓰리테스트'
const LEGACY_ROW = {
  C_BRAND_NM: "싹쓰리테스트",
  C_CO_NM: "테스트바이오(주)",
  C_ITEM_NM: "식물추출물",
  C_AGCHM_SE_NM: "유기농자재",
  C_CROP_NM: "마늘",
  C_APLCN_DSINST_NM: "흰잎마름병",
  A_DLTN_MLTPL_REGVL: "500배",
  C_USE_MTHD_REGVL: "발병 초 경엽 살포",
  A_SAFE_USE_ERA_REGVL: "수확 7일 전까지",
  A_SAFE_USE_NOFTM_REGVL: "3회 이하",
};

const mockFetch = async (input: any, init?: any): Promise<any> => {
  const u = new URL(String(input));
  if (u.hostname.startsWith("mock.psis")) {
    psisCalls++;
    if (psisFail) throw new Error("PSIS 연결 실패");
    const qb = u.searchParams.get("pestiBrandName") ?? "";
    const rows = PSIS.filter((r) => (!qb || r.brand.includes(qb)));
    const xml = rows.length === 0 ? EMPTY_XML : psisXml(rows);
    return { ok: true, status: 200, text: async () => xml, json: async () => ({}) };
  }
  const apiNo = u.searchParams.get("apiNo") ?? "";
  const isOrganic = apiNo === "API000000046";
  if (isOrganic) organicCalls++;
  else mafraCalls++;
  if (mafraMode === "abort") throw new Error("This operation was aborted");
  if (mafraMode === "hang") {
    return await new Promise((_, reject) => {
      const sig = init?.signal;
      if (!sig) return;
      if (sig.aborted) reject(new Error("This operation was aborted"));
      else sig.addEventListener("abort", () => reject(new Error("This operation was aborted")));
    });
  }
  if (isOrganic) {
    const qb = u.searchParams.get("BRAND_NM") ?? "";
    const items = qb.includes("싹쓰리테스트") ? [{ BRAND_NM: "싹쓰리테스트", CROP_NM: "마늘", APLCN_DSINST_NM: "흰잎마름병", USGQTY_REGVL: "500배", MTRLS_NM: "식물추출물", CO_NM: "테스트바이오(주)", USE_YN: "Y" }] : [];
    return { ok: true, status: 200, json: async () => ({ body: { items } }), text: async () => "" };
  }
  const brand = u.searchParams.get("C_BRAND_NM") ?? "";
  const items = brand.includes("싹쓰리테스트") ? [LEGACY_ROW] : [];
  return { ok: true, status: 200, json: async () => ({ body: { items } }), text: async () => "" };
};
(globalThis as any).fetch = mockFetch;

async function run() {
  process.env.PSIS_API_KEY = "test-psis-key";
  process.env.PSIS_API_URL = "https://mock.psis.local/openApi";
  process.env.MAFRA_API_KEY = "test-mafra-key";
  process.env.MAFRA_API_URL = "https://mock.mafra.local/portal/apiRequest";
  delete process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_PRIVATE_KEY;

  const OF = require("../app/v2/lib/officialFetch") as typeof import("../app/v2/lib/officialFetch");
  const MH = require("../app/v2/lib/mafraHealth") as typeof import("../app/v2/lib/mafraHealth");

  // 0) 등록된 농약(다코닐)은 그대로 찾고, 보조 자료는 부르지 않는다
  mafraMode = "abort";
  MH.resetMafraHealth();
  const known = await OF.findOfficial("다코닐", "마늘");
  check("⓪ 다코닐: PSIS에서 찾음 (ok·1종)", known.ok && known.products.length === 1 && known.products[0].product_name === "다코닐", JSON.stringify(known).slice(0, 200));
  check("⓪ 다코닐: 보조 자료 호출 0", mafraCalls === 0 && organicCalls === 0, `mafra=${mafraCalls} organic=${organicCalls}`);

  // ① 없는 이름(칼슘왕) + 보조 자료 장애 → 502가 아니라 ok:true·빈 목록
  mafraMode = "abort";
  MH.resetMafraHealth();
  const t1 = Date.now();
  const missing = await OF.findOfficial("칼슘왕", "마늘");
  const ms1 = Date.now() - t1;
  check("① 칼슘왕: ok:true (upstream 아님)", missing.ok === true, JSON.stringify(missing).slice(0, 200));
  check("① 칼슘왕: products 빈 목록 → 화면은 '뒷면 찍어 주세요' 안내", missing.ok && missing.products.length === 0, JSON.stringify(missing).slice(0, 200));
  check("① 칼슘왕: 보조 자료는 한 번만 시도", mafraCalls === 1, `mafra=${mafraCalls}`);
  check("① 칼슘왕: 실패 뒤 보조 자료 휴지기로 들어감", MH.isMafraDown() === true);
  check("① 칼슘왕: 유기농 자료는 부르지 않음", organicCalls === 0, `organic=${organicCalls}`);
  check("① 칼슘왕: 빨리 끝남 (2초 안)", ms1 < 2000, `${ms1}ms`);

  // ② 휴지기 중 다른 없는 이름 → 보조 자료를 다시 부르지 않고 즉시 빈 목록
  const mafraBefore = mafraCalls;
  const organicBefore = organicCalls;
  const t2 = Date.now();
  const missing2 = await OF.findOfficial("없는약테스트", "마늘");
  const ms2 = Date.now() - t2;
  check("② 없는약테스트: ok:true·빈 목록", missing2.ok === true && missing2.products.length === 0, JSON.stringify(missing2).slice(0, 200));
  check("② 없는약테스트: 보조 자료 재호출 없음", mafraCalls === mafraBefore && organicCalls === organicBefore, `mafra=${mafraCalls} organic=${organicCalls}`);
  check("② 없는약테스트: 즉시 끝남 (1초 안)", ms2 < 1000, `${ms2}ms`);

  // ③ 보조 자료가 살아 있으면 그 자료에서 찾는다
  mafraMode = "ok";
  MH.resetMafraHealth();
  const legacy = await OF.findOfficial("싹쓰리테스트", "마늘");
  check("③ 싹쓰리테스트: 보조 자료에서 찾음", legacy.ok && legacy.products.length >= 1 && legacy.products[0].product_name === "싹쓰리테스트", JSON.stringify(legacy).slice(0, 200));
  check("③ 싹쓰리테스트: 출처가 병해충별 자재 정보", legacy.ok && legacy.source === OFFICIAL_SOURCE, legacy.ok ? String(legacy.source) : "");
  check("③ 싹쓰리테스트: 성공하면 휴지기 해제", MH.isMafraDown() === false);

  // ④ PSIS 자체가 실패하면 진짜 장애(upstream)로 올린다
  psisFail = true;
  mafraMode = "ok";
  MH.resetMafraHealth();
  const upstream = await OF.findOfficial("업스트림테스트", "마늘");
  check("④ PSIS 실패: ok:false·upstream", upstream.ok === false && upstream.code === "upstream", JSON.stringify(upstream).slice(0, 200));
  check("④ PSIS 실패: 보조 자료 휴지기로 만들지 않음", MH.isMafraDown() === false);
  psisFail = false;

  // ⑤ PSIS 열쇠가 없으면 보조 자료가 유일한 자료 → 실패는 그대로 upstream
  delete process.env.PSIS_API_KEY;
  mafraMode = "abort";
  MH.resetMafraHealth();
  const only = await OF.findOfficial("엠파라전용테스트", "마늘");
  check("⑤ PSIS 열쇠 없음+보조 자료 실패: ok:false·upstream", only.ok === false && only.code === "upstream", JSON.stringify(only).slice(0, 200));
  process.env.PSIS_API_KEY = "test-psis-key";

  // ⑥ 보조 자료가 응답 없이 멈춰 있으면 5초에 끊고 빈 목록
  mafraMode = "hang";
  MH.resetMafraHealth();
  const t3 = Date.now();
  const hung = await OF.findOfficial("타임아웃테스트", "마늘");
  const ms3 = Date.now() - t3;
  check("⑥ 멈춘 보조 자료: ok:true·빈 목록", hung.ok === true && hung.products.length === 0, JSON.stringify(hung).slice(0, 200));
  check("⑥ 멈춘 보조 자료: 5초에 끊음 (4.5~7초)", ms3 >= 4500 && ms3 < 7000, `${ms3}ms`);
  check("⑥ 멈춘 보조 자료: 휴지기로 들어감", MH.isMafraDown() === true);

  console.log(`\nproduct-fallback tests: ${total}, failed: ${failures}`);
  if (failures > 0) process.exit(1);
}

run().catch((e) => {
  console.error("시험 실행 오류", e);
  process.exit(1);
});
