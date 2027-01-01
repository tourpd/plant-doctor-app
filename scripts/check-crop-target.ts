// scripts/check-crop-target.ts
// 회귀 시험: "내 작물 + 병해" 처방(findForTarget)에서 작물 이름 부분일치 오매칭 막기.
//   PSIS(농약안전정보시스템)의 cropName 조건은 "포함" 검색이라
//   '딸기'로 물으면 '산딸기' 줄이, '고추'로 물으면 '단고추류' 줄이, '파'로 물으면 '양파'·'쪽파' 줄이 함께 온다.
//   이 시험은 진짜 PSIS처럼 "포함" 검색을 흉내 내는 가짜 서버로 그 상황을 재현한다.
// 실행(예):
//   ./node_modules/.bin/tsc scripts/check-crop-target.ts --outDir <임시폴더> --module commonjs --target es2020 \
//     --esModuleInterop --skipLibCheck --moduleResolution node --resolveJsonModule --strict false
//   node <임시폴더>/scripts/check-crop-target.js
import { cropMatch, myCropNames } from "../app/v2/lib/crop";
import { rowsToProducts } from "../app/v2/lib/official";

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

// ─────────────────────────────────────────────────────────────
// 1) 작물 이름 경계 단위 시험 (기존 check-dose.ts의 39개는 그대로 두고, 위험 짝을 더한다)
// ─────────────────────────────────────────────────────────────
const BOUNDARY: [string, string, boolean][] = [
  // 딸기 vs 산딸기·복분자딸기·나무딸기
  ["산딸기", "딸기", false],
  ["복분자딸기", "딸기", false],
  ["나무딸기", "딸기", false],
  ["딸기", "산딸기", false],
  ["산딸기", "산딸기", true],
  ["딸기", "딸기", true],
  // 고추 vs 단고추류·파프리카·피망
  ["단고추류", "고추", false],
  ["고추", "단고추류", false],
  ["고추(단고추류 포함)", "고추", true],
  ["고추(단고추류 포함)", "파프리카", true],
  ["단고추류", "파프리카", true],
  ["단고추류", "피망", true],
  ["파프리카", "고추", false],
  // 배 vs 배추
  ["배추", "배", false],
  ["양배추", "배", false],
  ["배", "배추", false],
  ["배", "배", true],
  // 파 vs 양파·쪽파·파프리카
  ["양파", "파", false],
  ["쪽파", "파", false],
  ["파프리카", "파", false],
  ["파(쪽파 포함)", "파", true],
  ["파", "대파", true],
  ["쪽파", "쪽파", true],
  // 무 vs 무화과
  ["무화과", "무", false],
  ["무", "무화과", false],
  // 감 vs 감자·감귤·단감
  ["감자", "감", false],
  ["감귤", "감", false],
  ["감", "감자", false],
  ["감(단감 포함)", "단감", true],
];
for (const [reg, mine, want] of BOUNDARY) {
  check(`cropMatch("${reg}", "${mine}") = ${want}`, cropMatch(reg, mine) === want);
}
check('myCropNames("파프리카")에 단고추류', myCropNames("파프리카").includes("단고추류"));
check('myCropNames("대파")에 파', myCropNames("대파").includes("파"));
check('myCropNames("피망")에 단고추류', myCropNames("피망").includes("단고추류"));

// ─────────────────────────────────────────────────────────────
// 2) 공식 등록 자료 묶기(rowsToProducts): 딸기 밭에 산딸기 등록약이 "내 작물 등록"으로 붙지 않는다
// ─────────────────────────────────────────────────────────────
const mkRow = (o: Record<string, string>) => ({
  C_BRAND_NM: "다이센엠45",
  C_ITEM_NM: "Mancozeb WP 75 %",
  C_CO_NM: "(주)팜한농",
  A_PRPS_REGVL: "살균제",
  ...o,
});
const daisenRows = [
  mkRow({
    C_CROP_NM: "산딸기",
    C_APLCN_DSINST_NM: "점무늬병",
    A_DLTN_MLTPL_REGVL: "500배",
    C_USGQTY_REGVL: "500배",
    C_USE_MTHD_REGVL: "발병 초부터 경엽처리",
    A_SAFE_USE_ERA_REGVL: "수확 7일 전까지",
    A_SAFE_USE_NOFTM_REGVL: "3회 이하",
    PSIS_PESTI_CODE: "P1",
    PSIS_USE_SEQ: "1",
  }),
  mkRow({
    C_CROP_NM: "감귤",
    C_APLCN_DSINST_NM: "검은점무늬병",
    A_DLTN_MLTPL_REGVL: "500배",
    C_USGQTY_REGVL: "500배",
    C_USE_MTHD_REGVL: "발병 초부터 경엽처리",
    PSIS_PESTI_CODE: "P1",
    PSIS_USE_SEQ: "2",
  }),
];
const pStraw = rowsToProducts(daisenRows, "딸기")[0];
check("rowsToProducts(딸기): 산딸기 줄을 내 작물로 세지 않음 (my_use_index null)", pStraw.my_use_index === null, `got ${pStraw.my_use_index}`);
check("rowsToProducts(딸기): 요약이 '딸기: …'로 시작하지 않음", !(pStraw.summary.where ?? "").startsWith("딸기:"), pStraw.summary.where ?? "");
const pRasp = rowsToProducts(daisenRows, "산딸기")[0];
check(
  "rowsToProducts(산딸기): 내 작물 줄 = 산딸기 점무늬병 · 500배 · 수확 7일 전",
  pRasp.my_use_index === 0 &&
    pRasp.uses[0].crop === "산딸기" &&
    pRasp.uses[0].target === "점무늬병" &&
    pRasp.uses[0].dilution === "500배" &&
    pRasp.uses[0].phi_days === 7 &&
    (pRasp.summary.where ?? "").startsWith("산딸기: 점무늬병"),
  JSON.stringify({ idx: pRasp.my_use_index, where: pRasp.summary.where, use0: pRasp.uses[0] })
);

// ─────────────────────────────────────────────────────────────
// 3) findForTarget: 가짜 PSIS(포함 검색)로 실제 상황을 재현
// ─────────────────────────────────────────────────────────────
process.env.PSIS_API_KEY = "test-psis-key";
process.env.PSIS_API_URL = "https://mock.psis.local/openApi";
process.env.MAFRA_API_KEY = "test-mafra-key";
process.env.MAFRA_API_URL = "https://mock.mafra.local/portal/apiRequest";

type PRow = { code: string; seq: string; crop: string; target: string; brand: string; item?: string; comp?: string; symbl?: string; dil?: string; era?: string; num?: string; use?: string };
const PSIS: PRow[] = [
  // 점무늬병: 산딸기 등록만 있다 (딸기 등록 없음) — 다이센엠45·내비균
  { code: "P1", seq: "11", crop: "산딸기", target: "점무늬병", brand: "다이센엠45", item: "Mancozeb WP 75 %", comp: "(주)팜한농", dil: "500배", era: "수확 7일 전까지", num: "3회 이하" },
  { code: "P2", seq: "12", crop: "산딸기", target: "점무늬병", brand: "내비균", item: "Difenoconazole WG 10 %", comp: "(주)태준아그로텍", dil: "2,000배", era: "수확 7일 전까지", num: "3회 이하" },
  // 잿빛곰팡이병: 딸기·산딸기 모두 등록된 약 A, 산딸기만 등록된 약 B
  { code: "P3", seq: "21", crop: "딸기", target: "잿빛곰팡이병", brand: "딸기잿빛A", item: "보스칼리드 SC 50 %", comp: "테스트농약(주)", dil: "1,000배", era: "수확 3일 전까지", num: "3회 이하" },
  { code: "P3", seq: "22", crop: "산딸기", target: "잿빛곰팡이병", brand: "딸기잿빛A", item: "보스칼리드 SC 50 %", comp: "테스트농약(주)", dil: "800배", era: "수확 7일 전까지", num: "3회 이하" },
  { code: "P4", seq: "23", crop: "산딸기", target: "잿빛곰팡이병", brand: "산딸기전용B", item: "플루디옥소닐 SC 50 %", comp: "테스트농약(주)", dil: "700배", era: "수확 7일 전까지", num: "3회 이하" },
  // 탄저병: 고추 / 고추(단고추류 포함) / 단고추류
  { code: "P5", seq: "31", crop: "고추", target: "탄저병", brand: "고추탄저A", item: "아족시스트로빈 SC 21.7 %", comp: "테스트농약(주)", dil: "1,000배", era: "수확 7일 전까지", num: "3회 이하" },
  { code: "P6", seq: "32", crop: "단고추류", target: "탄저병", brand: "단고추전용B", item: "피라클로스트로빈 WG 20 %", comp: "테스트농약(주)", dil: "2,000배", era: "수확 7일 전까지", num: "3회 이하" },
  { code: "P7", seq: "33", crop: "고추(단고추류 포함)", target: "탄저병", brand: "단고추등록C", item: "디페노코나졸 WG 10 %", comp: "테스트농약(주)", dil: "1,500배", era: "수확 7일 전까지", num: "3회 이하" },
  { code: "P8", seq: "34", crop: "단고추류", target: "탄저병", brand: "파프리카등록D", item: "만디프로파미드 SC 40 %", comp: "테스트농약(주)", dil: "3,000배", era: "수확 7일 전까지", num: "3회 이하" },
  // 노균병: 파 / 파(쪽파 포함) / 양파 / 쪽파
  { code: "P9", seq: "41", crop: "파", target: "노균병", brand: "파노균A", item: "디메토모르프 EC 46 %", comp: "테스트농약(주)", dil: "1,000배", era: "수확 14일 전까지", num: "3회 이하" },
  { code: "P10", seq: "42", crop: "파(쪽파 포함)", target: "노균병", brand: "파쪽파B", item: "메탈락실 WG 25 %", comp: "테스트농약(주)", dil: "2,000배", era: "수확 7일 전까지", num: "3회 이하" },
  { code: "P11", seq: "43", crop: "양파", target: "노균병", brand: "양파전용C", item: "시목사닐 WG 21.7 %", comp: "테스트농약(주)", dil: "500배", era: "수확 7일 전까지", num: "5회 이하" },
  { code: "P12", seq: "44", crop: "쪽파", target: "노균병", brand: "쪽파전용D", item: "프로피네브 WP 70 %", comp: "테스트농약(주)", dil: "800배", era: "수확 7일 전까지", num: "3회 이하" },
];

type ORow = { BRAND_NM: string; CROP_NM: string; APLCN_DSINST_NM: string; USGQTY_REGVL: string; MTRLS_NM?: string; CO_NM?: string; USE_YN?: string };
const ORGANIC: ORow[] = [
  { BRAND_NM: "유기산딸기자재", CROP_NM: "산딸기", APLCN_DSINST_NM: "점무늬병", USGQTY_REGVL: "1,000배", MTRLS_NM: "식물추출물", CO_NM: "테스트유기(주)" },
  { BRAND_NM: "유기딸기자재", CROP_NM: "딸기", APLCN_DSINST_NM: "점무늬병", USGQTY_REGVL: "1,000배", MTRLS_NM: "식물추출물", CO_NM: "테스트유기(주)" },
];

function psisXml(rows: PRow[]): string {
  const items = rows
    .map(
      (r) =>
        `<item><pestiCode>${r.code}</pestiCode><diseaseUseSeq>${r.seq}</diseaseUseSeq><cropName>${r.crop}</cropName>` +
        `<diseaseWeedName>${r.target}</diseaseWeedName><pestiBrandName>${r.brand}</pestiBrandName><compName>${r.comp ?? "테스트농약(주)"}</compName>` +
        `<pestiKorName>${r.item ?? "테스트약"}</pestiKorName><engName>${r.item ?? "테스트약"}</engName><useName>${r.use ?? "살균제"}</useName>` +
        `<indictSymbl>${r.symbl ?? "M3"}</indictSymbl><dilutUnit>${r.dil ?? "1,000배"}</dilutUnit><pestiUse>발병 초부터 경엽처리</pestiUse>` +
        `<useSuittime>${r.era ?? "수확 7일 전까지"}</useSuittime><useNum>${r.num ?? "3회 이하"}</useNum></item>`
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><response><totalCount>${rows.length}</totalCount><body><list>${items}</list></body></response>`;
}

let psisCalls: string[] = [];
const mockFetch = async (input: any): Promise<any> => {
  const u = new URL(String(input));
  const isXml = u.hostname.startsWith("mock.psis");
  if (isXml) {
    const qc = u.searchParams.get("cropName") ?? "";
    const qt = u.searchParams.get("diseaseWeedName") ?? "";
    const qb = u.searchParams.get("pestiBrandName") ?? "";
    psisCalls.push(u.searchParams.toString());
    // 실제 PSIS처럼 "포함" 검색으로 흉내 낸다
    const rows = PSIS.filter((r) => (!qc || r.crop.includes(qc)) && (!qt || r.target.includes(qt)) && (!qb || r.brand.includes(qb)));
    const xml = rows.length === 0 ? `<?xml version="1.0" encoding="UTF-8"?><response><totalCount>0</totalCount><body><list></list></body></response>` : psisXml(rows);
    return { ok: true, status: 200, text: async () => xml, json: async () => JSON.parse("{}") };
  }
  const apiNo = u.searchParams.get("apiNo") ?? "";
  if (apiNo === "API000000046") {
    const qb = u.searchParams.get("BRAND_NM") ?? "";
    const qt = u.searchParams.get("APLCN_DSINST_NM") ?? "";
    const items = ORGANIC.filter((r) => (!qb || r.BRAND_NM.includes(qb)) && (!qt || r.APLCN_DSINST_NM.includes(qt)) && r.USE_YN !== "N");
    return { ok: true, status: 200, json: async () => ({ body: { items } }), text: async () => "" };
  }
  // 옛 병해충별 자재 정보(API000000070): 시험에서는 빈 응답
  return { ok: true, status: 200, json: async () => ({ body: { items: [] } }), text: async () => "" };
};
(globalThis as any).fetch = mockFetch;

const OF = require("../app/v2/lib/officialFetch") as typeof import("../app/v2/lib/officialFetch");
const officialOnly = (products: any[]) => products.filter((p) => !p.source_label);
const cropOfFirstUse = (p: any) => (p.uses[p.my_use_index ?? 0] ?? {}).crop;

async function run() {
  // (가) 딸기 + 점무늬병 — PSIS가 산딸기 줄만 돌려주는 경우
  const a = await OF.findForTarget("딸기", "점무늬병");
  const aNames = officialOnly(a.products).map((p) => p.product_name);
  check("findForTarget(딸기, 점무늬병): 산딸기 등록약 다이센엠45 제외", !aNames.includes("다이센엠45"), JSON.stringify(aNames));
  check("findForTarget(딸기, 점무늬병): 산딸기 등록약 내비균 제외", !aNames.includes("내비균"), JSON.stringify(aNames));
  check("findForTarget(딸기, 점무늬병): 유기농 산딸기 자재 제외", !aNames.includes("유기산딸기자재"), JSON.stringify(aNames));
  check("findForTarget(딸기, 점무늬병): 유기농 딸기 자재는 포함", aNames.includes("유기딸기자재"), JSON.stringify(aNames));
  const aAnyOther = officialOnly(a.products).filter((p) => p.my_use_index === null || cropOfFirstUse(p) !== "딸기");
  check("findForTarget(딸기, 점무늬병): 내 작물(딸기)이 아닌 사용줄을 단 약이 하나도 없음", aAnyOther.length === 0, JSON.stringify(aAnyOther.map((p) => [p.product_name, cropOfFirstUse(p)])));
  // 딸기 밭 결과에 산딸기 사용법 숫자가 새어 나오지 않는다
  const aDaisen = a.products.find((p) => p.product_name === "다이센엠45");
  check("findForTarget(딸기, 점무늬병): 다이센엠45가 목록에 없음(수확 7일·500배·3회 미노출)", !aDaisen);

  // (나) 딸기 + 잿빛곰팡이병 — 딸기 줄과 산딸기 줄이 섞여 오는 경우
  const b = await OF.findForTarget("딸기", "잿빛곰팡이병");
  const bOff = officialOnly(b.products);
  const bNames = bOff.map((p) => p.product_name);
  check("findForTarget(딸기, 잿빛곰팡이병): 딸기잿빛A 포함", bNames.includes("딸기잿빛A"), JSON.stringify(bNames));
  check("findForTarget(딸기, 잿빛곰팡이병): 산딸기전용B 제외", !bNames.includes("산딸기전용B"), JSON.stringify(bNames));
  const bA = bOff.find((p) => p.product_name === "딸기잿빛A");
  check(
    "findForTarget(딸기, 잿빛곰팡이병): A의 사용 줄은 딸기 1,000배(산딸기 800배 아님)",
    !!bA && bA.my_use_index === 0 && bA.uses[0].crop === "딸기" && bA.uses[0].dilution === "1,000배" && cropOfFirstUse(bA) === "딸기",
    bA ? JSON.stringify({ i: bA.my_use_index, uses: bA.uses.map((u) => [u.crop, u.dilution]) }) : "missing"
  );

  // (다) 고추 + 탄저병 — PSIS가 단고추류 줄까지 돌려주는 경우
  const c = await OF.findForTarget("고추", "탄저병");
  const cNames = officialOnly(c.products).map((p) => p.product_name);
  check("findForTarget(고추, 탄저병): 고추탄저A 포함", cNames.includes("고추탄저A"), JSON.stringify(cNames));
  check("findForTarget(고추, 탄저병): 고추(단고추류 포함)은 포함", cNames.includes("단고추등록C"), JSON.stringify(cNames));
  check("findForTarget(고추, 탄저병): 단고추류 전용 B 제외", !cNames.includes("단고추전용B"), JSON.stringify(cNames));
  check("findForTarget(고추, 탄저병): 단고추류 전용 D 제외", !cNames.includes("파프리카등록D"), JSON.stringify(cNames));
  const cBad = officialOnly(c.products).filter((p) => p.my_use_index === null || !cropMatch(cropOfFirstUse(p), "고추"));
  check("findForTarget(고추, 탄저병): 내 작물이 아닌 사용줄을 단 약이 없음", cBad.length === 0, JSON.stringify(cBad.map((p) => [p.product_name, cropOfFirstUse(p)])));

  // (라) 파프리카 + 탄저병 — 별칭표(파프리카→단고추류)로 찾아야 한다
  const d = await OF.findForTarget("파프리카", "탄저병");
  const dNames = officialOnly(d.products).map((p) => p.product_name);
  check("findForTarget(파프리카, 탄저병): 별칭 단고추류 등록약 포함(파프리카등록D)", dNames.includes("파프리카등록D"), JSON.stringify(dNames));
  check("findForTarget(파프리카, 탄저병): 고추(단고추류 포함) 포함", dNames.includes("단고추등록C"), JSON.stringify(dNames));
  check("findForTarget(파프리카, 탄저병): 고추 전용 A 제외", !dNames.includes("고추탄저A"), JSON.stringify(dNames));

  // (마) 파 + 노균병 — PSIS가 양파·쪽파 줄까지 돌려주는 경우
  const e = await OF.findForTarget("파", "노균병");
  const eNames = officialOnly(e.products).map((p) => p.product_name);
  check("findForTarget(파, 노균병): 파노균A 포함", eNames.includes("파노균A"), JSON.stringify(eNames));
  check("findForTarget(파, 노균병): 파(쪽파 포함) 포함", eNames.includes("파쪽파B"), JSON.stringify(eNames));
  check("findForTarget(파, 노균병): 양파전용C 제외", !eNames.includes("양파전용C"), JSON.stringify(eNames));
  check("findForTarget(파, 노균병): 쪽파전용D 제외", !eNames.includes("쪽파전용D"), JSON.stringify(eNames));

  // (바) 산딸기 + 점무늬병 — 정당한 산딸기 등록은 그대로 나와야 한다
  const f = await OF.findForTarget("산딸기", "점무늬병");
  const fOff = officialOnly(f.products);
  const fDaisen = fOff.find((p) => p.product_name === "다이센엠45");
  check("findForTarget(산딸기, 점무늬병): 다이센엠45 포함", !!fDaisen);
  check(
    "findForTarget(산딸기, 점무늬병): 다이센엠45 = 산딸기 · 500배 · 수확 7일 · 3회",
    !!fDaisen && fDaisen.my_use_index === 0 && fDaisen.uses[0].crop === "산딸기" && fDaisen.uses[0].dilution === "500배" && fDaisen.uses[0].phi_days === 7 && fDaisen.uses[0].max_count === 3,
    fDaisen ? JSON.stringify(fDaisen.uses[0]) : "missing"
  );

  // (사) 제품 이름 검색(findOfficial): 딸기 밭에서 다이센엠45를 찾으면 산딸기 등록임을 밝히고 내 작물 등록으로 붙이지 않는다
  const g1 = await OF.findOfficial("다이센엠45", "딸기");
  const g1p = g1.ok ? g1.products.find((p) => p.product_name === "다이센엠45") : undefined;
  check("findOfficial(다이센엠45, 딸기): my_use_index null", !!g1p && g1p.my_use_index === null, g1p ? String(g1p.my_use_index) : "not found");
  check("findOfficial(다이센엠45, 딸기): 요약이 '딸기: …'로 시작하지 않음", !!g1p && !(g1p.summary.where ?? "").startsWith("딸기:"), g1p?.summary.where ?? "");
  check("findOfficial(다이센엠45, 딸기): '등록 작물' 안내", !!g1p && (g1p.summary.where ?? "").startsWith("등록 작물:"), g1p?.summary.where ?? "");
  const g2 = await OF.findOfficial("다이센엠45", "산딸기");
  const g2p = g2.ok ? g2.products.find((p) => p.product_name === "다이센엠45") : undefined;
  check(
    "findOfficial(다이센엠45, 산딸기): 산딸기 점무늬병 · 물에 500배",
    !!g2p && g2p.my_use_index === 0 && (g2p.summary.where ?? "").startsWith("산딸기: 점무늬병") && (g2p.summary.how_much ?? "").includes("500배"),
    g2p ? JSON.stringify(g2p.summary) : "not found"
  );

  console.log(`\ncrop-target tests: ${total}, failed: ${failures}`);
  if (failures > 0) process.exit(1);
}

run().catch((e) => {
  console.error("시험 실행 오류", e);
  process.exit(1);
});
