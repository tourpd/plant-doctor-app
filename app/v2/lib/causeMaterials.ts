// app/v2/lib/causeMaterials.ts
// 원인(영양결핍·생리장해·환경) → 비료·영양제·토양개선제 추천 매핑 (2026-12-20 P0-2)
//
// 절대 규칙
//  1) 병해·해충은 이 엔진을 쓰지 않는다. 법적 농약은 PSIS/공식 등록 자료 findForTarget() 만 쓴다.
//     → 여기서는 살충·살균·제초(농약)도, 병해·해충 관리용 자재도 추천하지 않는다.
//  2) 제품 이름·성분·희석·사용량·주의는 makerProducts.ts 카탈로그에 실제로 있는 것만
//     getMakerEntry()로 원문 그대로 읽는다. 새 제품명·숫자를 만들지 않는다.
//  6) 2026-12-21 대표님 지시: 영양·생육 보조 자재 추천은 **㈜도프 · 한국농자재 · ㈜부성바이오** 제품만 노출한다.
//     ㈜코리아아그로는 카탈로그에서도 뺏고, 그 밖의 제조사(제이아그로·휴바스코리아·휴바이옴 등)도 이 추천에서는 뺀다.
//     자사몰(kaftv24.cafe24.com)에서 판매 중인 제품을 먼저 보여 주고 '바로 구매' 링크를 단다.
//  3) 카탈로그의 작물 범위(crops)와 내 작물이 분명히 어긋나면 후보에서 뺀다.
//  4) 모든 추천은 "영양·생육 보조 자재 (법적 농약 아님)"이고 포장 라벨 확인을 동반한다.
//  5) 사용량·희석은 카탈로그·PSIS 원문 그대로만 표시한다.
import { cleanTableText, getMakerEntry } from "./makerProducts";
import type { MakerEntry, MakerUse } from "./makerProducts";
import { isPesticideCategory } from "./productKey";
import { cropMatch } from "./crop";

export type CauseMaterialProduct = {
  for_cause: string; // 이 자재를 붙인 원인 이름
  type: string; // 카탈로그 분류 (영양제·비료·유기농업자재 …)
  name: string;
  maker: string;
  ingredient: string;
  dilution: string | null; // 카탈로그 원문 표기 (예: "500배", "500~1,000배")
  usage: string; // 사용 방법 + 희석 + 시기 (카탈로그 원문)
  volume_10a: string | null; // 10a(약 300평)당 사용량 (카탈로그에 있을 때만)
  timing: string; // 사용 시기 (카탈로그 원문)
  caution: string; // 주의 (카탈로그 원문)
  source: string; // 출처 (카탈로그 원문)
  legal_note: string; // "영양·생육 보조 자재 (법적 농약 아님)"
  shop_url?: string; // 확인된 자사몰 상품만
  image_url?: string; // 자사몰 공식 대표 사진 (public/products/{상품번호}.webp)
};

export type CauseMaterialPlan = {
  cause: string; // 원래 원인 이름
  key: string; // 규칙 이름 (정규화)
  skipped: boolean; // 병해·해충·정상 → 자재 없음
  no_standalone: boolean; // 철 결핍처럼 카탈로그에 단독 성분 제품이 없는 경우
  check_first: boolean; // 자재보다 현장 확인이 먼저
  notice: string | null;
  products: CauseMaterialProduct[]; // 상위 2개
  candidates: string[]; // 작물·카탈로그와 맞는 전체 후보 이름 (우선순위 순)
};

export const LEGAL_NOTE = "영양·생육 보조 자재 (법적 농약 아님)";

/**
 * 2026-12-21 대표님 지시 — 영양·생육 보조 자재 추천에 노출할 수 있는 제조사는 이 셋뿐이다.
 *  ㈜도프 · ㈜한국농자재(수입·판매) · ㈜부성바이오(수입·판매)
 * ㈜코리아아그로는 카탈로그에서도 뺐고, 다른 제조사도 이 추천에서는 노출하지 않는다.
 */
export const RECOMMEND_MAKERS = ["㈜도프", "㈜한국농자재", "㈜부성바이오"] as const;
export function isRecommendMaker(maker: string | null | undefined): boolean {
  const m = String(maker ?? "");
  if (/코리아아그로/.test(m)) return false;
  return /도프|한국농자재|부성바이오/.test(m);
}

// 확인된 자사몰(kaftv24.cafe24.com) 상품 링크만 — 농약 링크는 없다.
// 2026-12-21 자사몰 상품 목록(93종)·상세 주소 직접 확인. 대표 상품(작은 용량) 상세 페이지로 보낸다.
// 상품: 126 아미65 500ml · 118 싹쓰리충 · 127 멸규니 500ml · 135 총나와 500ml · 119 싹쓰리층 골드 500ml
//       134 플라워나라 · 144 씨에스타 500ml · 141 메가파워칼40 2kg · 140 아미 칼붕마 500ml · 138 하이CaO 23 4L
//       137 청명탄 500ml · 142 육묘짱 1kg · 152 도프 배추 결구대장 500g · 131 멀티피드 부스터 2kg · 130 도프 초산칼슘 10kg
//       82 켈팍 1L · 93 케이플러스 2kg · 84 하이파 멀티피드 25kg · 103 아미노캡 1L · 83 멀티코트 25kg
//       27 아즈모엠지 1kg · 26 오가노썰 20S 1L
export const SHOP_URLS: Record<string, string> = {
  "아미65": "https://kaftv24.cafe24.com/product/아미65-500ml-고농도-아미노산-붕소-미량요소-복합비료/126/",
  "싹쓰리충": "https://kaftv24.cafe24.com/product/싹쓰리충/118/",
  "멸규니":
    "https://kaftv24.cafe24.com/product/멸규니-500ml-유기농자재-고추-탄저병-잿빛곰팡이병-더댕이병-흰가루병노균병-덩굴마름병-균핵병도열병/127/",
  "총나와": "https://kaftv24.cafe24.com/product/총나와-500ml-총채벌레-유인제/135/",
  "싹쓰리충 골드": "https://kaftv24.cafe24.com/product/싹쓰리층-골드-500ml-유기농-살충제/119/",
  "플라워나라":
    "https://kaftv24.cafe24.com/product/플라워나라-개화기-전후-사용-시-화아-안정과-생리-균형을-돕는-제품/134/",
  "씨에스타":
    "https://kaftv24.cafe24.com/product/씨에스타-500ml-해조추출물-50-고함량-국내-추출기술/144/",
  "메가파워칼40":
    "https://kaftv24.cafe24.com/product/메가파워칼40-2kg-칼슘-40의-고함량-분말형으로-전-생육기-사용가능한-제품/141/",
  "아미 칼붕마":
    "https://kaftv24.cafe24.com/product/아미-칼붕마-500ml-프리아미노산·칼슘·마그네슘·붕소·몰리브덴을-골고루-함유해-전-생육기-개화·수정·착과-안정에-도움을-준다/140/",
  "하이CaO 23":
    "https://kaftv24.cafe24.com/product/하이cao-23-4리터-칼슘-23-이상과-아미노산·미량요소를-결합한-고함량-칼슘-솔루션을-제공/138/",
  "청명탄":
    "https://kaftv24.cafe24.com/product/청명탄-500ml-청태와-이끼-걱정을-손쉽게-해결하는-프리미엄-솔루션/137/",
  "육묘짱":
    "https://kaftv24.cafe24.com/product/육묘짱-1kg-20-10-20mgote-조성으로-육묘-단계-초기-생육-균형을-빠르게-구축/142/",
  "배추 결구대장": "https://kaftv24.cafe24.com/product/도프-배추-결구대장-500g/152/",
  "멀티피드 부스터": "https://kaftv24.cafe24.com/product/멀티피드-부스터-2-kg-엽면시비-전용비료/131/",
  "도프 초산칼슘": "https://kaftv24.cafe24.com/product/캴슘함량-32-도프-초산칼슘-10kg/130/",
  "켈팍":
    "https://kaftv24.cafe24.com/product/모종-활착·뿌리발근-촉진용-해조추출물-켈팍-1리터l-정식-직후/82/",
  "케이플러스":
    "https://kaftv24.cafe24.com/product/케이플러스-2kg-개화-후-당도·과비대용-칼륨-강화-엽면비료-비료-가리-44/93/",
  "하이파 멀티피드":
    "https://kaftv24.cafe24.com/product/하이파-멀티피드-25kg-다목적-수용성-npk-복합비료/84/",
  "아미노캡": "https://kaftv24.cafe24.com/product/아미노캡-1리터-aminocab-1l-스페인-프리막-제품/103/",
  "멀티코트": "https://kaftv24.cafe24.com/product/멀티코트-6개월-완효성-비료-25kg/83/",
  "아즈모엠지":
    "https://kaftv24.cafe24.com/product/아즈모엠지-1kg-입제-유황-비료-흰가루병-탄저병-방제-고추-양파-마늘-감자-고구마/27/",
  "오가노썰 20S": "https://kaftv24.cafe24.com/product/오가노썰-20s-1리터/26/",
};

// 자사몰 공식 대표 사진(og:image)을 360×360 흰 배경 WebP로 정제해 넣은 파일 — SHOP_URLS 와 같은 22종, 같은 키
export const SHOP_IMAGES: Record<string, string> = {
  "아미65": "/products/126.webp",
  "싹쓰리충": "/products/118.webp",
  "멸규니": "/products/127.webp",
  "총나와": "/products/135.webp",
  "싹쓰리충 골드": "/products/119.webp",
  "플라워나라": "/products/134.webp",
  "씨에스타": "/products/144.webp",
  "메가파워칼40": "/products/141.webp",
  "아미 칼붕마": "/products/140.webp",
  "하이CaO 23": "/products/138.webp",
  "청명탄": "/products/137.webp",
  "육묘짱": "/products/142.webp",
  "배추 결구대장": "/products/152.webp",
  "멀티피드 부스터": "/products/131.webp",
  "도프 초산칼슘": "/products/130.webp",
  "켈팍": "/products/82.webp",
  "케이플러스": "/products/93.webp",
  "하이파 멀티피드": "/products/84.webp",
  "아미노캡": "/products/103.webp",
  "멀티코트": "/products/83.webp",
  "아즈모엠지": "/products/27.webp",
  "오가노썰 20S": "/products/26.webp",
};

export type CauseRule = {
  key: string;
  test: RegExp;
  /** 카탈로그에 있는 정확한 제품명 — 우선순위 순 */
  products: string[];
  notice?: string;
  check_first?: boolean;
  no_standalone?: boolean;
};

export const CAUSE_RULES: CauseRule[] = [
  {
    key: "정상",
    test: /^(정상|이상\s*없음|건강)/,
    products: [],
    notice: "사진에서는 병해충이 보이지 않습니다. 지금은 약·비료를 더하지 마세요.",
  },
  {
    key: "질소 결핍",
    test: /질소\s*(결핍|부족)|(^|\s)N\s*결핍/i,
    products: [
      "배추 결구대장",
      "하이파 멀티피드",
      "육묘짱",
      "질산칼슘LX",
    ],
    notice:
      "먼저 감별하세요: 아랫잎(오래된 잎)부터 전체가 노랗게 변하고 생장이 멈췄는지, 새잎 잎맥 사이만 노란지, 흙 3cm와 뿌리 냄새·물러짐은 어떤지 확인한 뒤에 질소 비료를 주세요. 뿌리썩음·저온이면 질소 비료가 오히려 해롭습니다.",
    check_first: true,
  },
  {
    key: "칼슘 결핍",
    test: /칼슘\s*(결핍|부족)|석회\s*(결핍|부족)|배꼽\s*썩음|\bCa\s*결핍/i,
    products: [
      "메가파워칼40",
      "하이CaO 23",
      "아미 칼붕마",
      "도프 초산칼슘",
      "아미노캡",
      "질산칼슘LX",
    ],
    notice:
      "칼슘은 이동이 느려 잎에 뿌리기(엽면)와 물 주기(관주)를 함께, 7~14일 간격 2~3회가 카탈로그 공통입니다. 새잎 끝 갈변·생장점 기형 또는 고추·토마토 과실 배꼽의 검은 상처인지 먼저 확인하세요.",
  },
  {
    key: "칼륨 결핍",
    test: /칼륨\s*(결핍|부족)|칼리\s*(결핍|부족)|가리\s*(결핍|부족)|(^|\s)K\s*결핍/i,
    products: ["케이플러스"],
    notice: "잎 가장자리부터 누렇게 타고 마르는지, 흙이 마르지 않았는지 먼저 확인하세요.",
  },
  {
    key: "철 결핍",
    test: /(철|철분)\s*(결핍|부족)|(^|\s)Fe\s*(결핍|부족)/i,
    products: ["도프미네랄"],
    no_standalone: true,
    notice:
      "철 단독 제품은 카탈로그에 없습니다. ① 토양 pH(석회 과다)를 먼저 확인하고 ② 종합 미량요소제로 보충한 뒤 ③ 철 성분 단독 제품은 포장 라벨·농협에 확인하세요. 새잎의 잎맥은 녹색이고 잎맥 사이만 노란지 보세요.",
  },
  {
    key: "미량요소 결핍",
    test: /(붕소|망간|아연|구리|몰리브덴|마그네슘|고토)\s*(결핍|부족)|미량\s*요소\s*(결핍|부족)/,
    products: ["도프미네랄"],
    notice:
      "카탈로그 성분표에 적힌 미량요소 복합제입니다. 내 작물에 빠진 성분이 정말 들어 있는지 포장 라벨의 성분표를 확인하세요.",
  },
  {
    key: "저온 장해",
    test: /저온|냉해|동해|한해|서리/,
    products: ["냉아웃", "튼튼모", "아미65", "럭스", "알렉신", "씨에스타"],
    notice:
      "약 없이 보온·배수 점검부터: 밤 최저기온·서리, 잎이 물러지지 않고 말랐는지(냉해) / 물러졌는지(동해·과습)를 확인하세요. 아래 자재는 스트레스 경감 보조로만 쓰세요.",
  },
  {
    key: "고온·일소",
    test: /일소|고온\s*(장해|피해|스트레스)|열해|햇볕.*데임|햇빛.*데임/,
    products: ["메가파워칼40", "하이CaO 23", "씨에스타", "아미65"],
    notice: "햇빛 받는 쪽 면만 희거나 갈색으로 탈색됐는지 확인하세요. 물 주기·차광·환기부터 살피세요.",
  },
  {
    key: "가뭄·건조",
    test: /가뭄|건조\s*(피해|장해|스트레스)?|수분\s*(부족|스트레스)|한발|메마름/,
    products: ["아미65", "씨에스타", "플라워나라", "프리아미노 30"],
    notice:
      "먼저 흙 3cm를 만져보세요 — 보슬보슬 마르면 물 부족(아침·저녁 한 번에 깊게 관수) / 질척·냄새면 과습(반대)입니다. 가뭄엔 약보다 관수·멀칭이 1차이고 자재는 보조입니다.",
  },
  {
    key: "과습·뿌리 손상",
    test: /과습|뿌리\s*(손상|장해|썩|활착|발근|부패)|침수|수해|염류\s*(집적|장해)/,
    products: [
      "켈팍",
      "오가노썰 20S",
      "뿌리잘나와",
      "에코쏠루트",
      "그래뉼휴믹",
      "올가닉 미네랄",
    ],
    notice:
      "뽑힌 뿌리의 흙을 털고 냄새·물러짐을 먼저 확인하세요. 과습이면 배수로·두둑 높이기·관수 중단이 먼저입니다.",
  },
  {
    key: "열과",
    test: /열과/,
    products: ["아미 칼붕마", "하이CaO 23", "메가파워칼40"],
    notice:
      "물 주기 급변(장마 전후)을 줄이세요. 칼슘·붕소 자재를 장마기 전후 엽면살포로 돕는 방법이 있습니다 — 포장 라벨의 사용량을 꼭 확인하세요.",
  },
  {
    key: "약해",
    test: /약해|농약\s*피해|제초제\s*피해|비산\s*피해/,
    products: [],
    check_first: true,
    notice:
      "최근 2주 안에 친 약 이름·농도를 확인하고 같은 약의 반복 살포를 멈추세요. 새로 나오는 잎이 정상인지 1주 뒤 살펴보세요.",
  },
  {
    key: "추대",
    test: /추대/,
    products: [],
    check_first: true,
    notice: "추대는 되돌리기 어렵습니다. 온도·일조 변화와 질소 과다를 확인하고 추대된 포기는 일찍 뽑으세요.",
  },
  {
    key: "비대·당도·착색",
    test: /비대|당도|착색|숙성|숙도/,
    products: ["과커요", "홍고추깔파워"],
    notice: "생육 후반 비대·착색·당도 관리 자재입니다. 질소 과다로 웃자라지 않게 하세요.",
  },
  {
    key: "생리장해",
    test: /^생리(적)?\s*(장해|장애)$/,
    products: [],
    check_first: true,
    notice:
      "이름만으로는 처방할 수 없습니다. 지금은 약을 치지 말고 ① 어느 잎이 노란지(아랫잎/새잎) ② 흙 3cm를 만져보기(마름/질척) ③ 잎 뒷면을 손전등으로 보기 — 세 가지를 먼저 확인하세요.",
  },
];

const collapse = (v: unknown): string =>
  String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const clip = (v: unknown, max: number): string => {
  const s = collapse(v);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

// ───────── 작물 호환 필터 ─────────
const GENERAL_CROPS = /전\s*작물|전작물|모든\s*작물|모든\s*모종|각종\s*작물|각종\s*원예작물|기타\s*작물|기타작물|등\s*전\s*작물/;
const UNKNOWN_CROPS = /공식\s*사용방법\s*표\s*참고|사용방법\s*표\s*참고/;

const GROUP_RE: Record<string, RegExp> = {
  과채: /^(고추|풋고추|청양고추|홍고추|건고추|꽈리고추|파프리카|피망|단고추|토마토|방울토마토|가지|오이|수박|참외|멜론|호박|애호박|단호박|딸기)$/,
  과수: /^(사과|배|감|단감|감귤|귤|포도|복숭아|자두|매실|체리|대추|밤|참다래|키위|유자)$/,
  엽채: /^(배추|양배추|상추|시금치|깻잎|잎들깨|부추|쪽파|파|대파|실파|브로콜리|콜라비|양상추)$/,
  구근: /^(마늘|양파|감자|고구마|당근|무|인삼|도라지)$/,
  곡물: /^(벼|논벼|보리|밀|옥수수|콩|팥)$/,
  화훼: /^(장미|화훼)$/,
};

const GROUP_WORDS: Record<string, string[]> = {
  과채: ["과채"],
  과수: ["과수"],
  엽채: ["엽채", "엽근채"],
  구근: ["구근", "근채", "엽근채"],
  곡물: ["곡물", "수도작"],
  화훼: ["화훼"],
};

/** 카탈로그 crops 문구가 내 작물에 맞는가 (모르는 문구는 막지 않는다) */
export function cropAllowed(cropsText: string | null | undefined, crop: string | null | undefined): boolean {
  const crops = collapse(cropsText);
  const c = collapse(crop).replace(/\s+/g, "");
  if (!c || !crops) return true;
  if (UNKNOWN_CROPS.test(crops)) return true;
  if (GENERAL_CROPS.test(crops)) return true;
  const text = crops.replace(/과\/엽채류/g, "과채류·엽채류");
  if (cropMatch(text, c)) return true;
  for (const [g, re] of Object.entries(GROUP_RE)) {
    if (re.test(c) && GROUP_WORDS[g].some((w) => text.includes(w))) return true;
  }
  return false;
}

/** 카탈로그에 병해·해충 관리용으로 분류된 자재는 이 엔진(비농약 보조)에서 뺀다 */
function isPestControl(entry: MakerEntry): boolean {
  if (isPesticideCategory(entry.category)) return true;
  return /유기농업자재\s*\([^)]*(병해|해충)|친환경\s*(병해|해충)|병해\s*관리|해충\s*관리/.test(entry.category ?? "");
}

function pickDilution(timing: string, dilutionX: number | null | undefined): string | null {
  const m = timing.match(/\d[\d,]*(?:\.\d+)?\s*(?:~\s*\d[\d,]*(?:\.\d+)?)?\s*배/);
  if (m) return m[0].replace(/\s+/g, "");
  if (typeof dilutionX === "number" && dilutionX > 0) return `${dilutionX.toLocaleString("ko-KR")}배`;
  return null;
}

function toProduct(entry: MakerEntry, forCause: string, crop: string): CauseMaterialProduct | null {
  const uses: MakerUse[] = entry.uses ?? [];
  const use = uses[0];
  if (!use) return null;
  const timing = clip(cleanTableText(use.timing), 600);
  const dilution = pickDilution(timing, use.dilution_x);
  const way = collapse(cleanTableText(use.way));
  const usage = [way, dilution ? `희석 ${dilution}` : null, timing].filter(Boolean).join(" · ").slice(0, 800);
  const amount =
    typeof use.per_10a_amount === "number" && use.per_10a_amount > 0
      ? `${use.per_10a_amount.toLocaleString("ko-KR")}${use.per_10a_unit ?? ""}/10a(약 300평)`
      : null;
  const rec: CauseMaterialProduct = {
    for_cause: forCause,
    type: entry.category,
    name: entry.name,
    maker: entry.maker,
    ingredient: entry.ingredient?.trim() || "카탈로그에 성분 표기 없음 — 포장 라벨 확인",
    dilution,
    usage,
    volume_10a: amount,
    timing,
    caution: clip(cleanTableText(entry.caution), 400),
    source: entry.source,
    legal_note: LEGAL_NOTE,
  };
  if (SHOP_URLS[entry.name]) rec.shop_url = SHOP_URLS[entry.name];
  if (SHOP_IMAGES[entry.name]) rec.image_url = SHOP_IMAGES[entry.name];
  void crop;
  return rec;
}

function findRule(causeName: string): CauseRule | null {
  const v = collapse(causeName);
  if (!v) return null;
  for (const r of CAUSE_RULES) if (r.test.test(v)) return r;
  return null;
}

export type CauseMaterialsInput = {
  crop?: string | null;
  causeName: string;
  kind?: string | null;
  farmType?: string | null;
  month?: number | null;
  confidence?: number | null;
};

/**
 * 원인 하나에 대한 비농약 농자재 추천.
 * 병해·해충은 이 함수가 비워서 돌려준다(법적 농약은 findForTarget()만).
 */
export function matchCauseMaterials(input: CauseMaterialsInput): CauseMaterialPlan {
  const cause = collapse(input.causeName);
  const kind = collapse(input.kind);
  const empty = (key: string, extra?: Partial<CauseMaterialPlan>): CauseMaterialPlan => ({
    cause,
    key,
    skipped: true,
    no_standalone: false,
    check_first: false,
    notice: null,
    products: [],
    candidates: [],
    ...extra,
  });

  if (kind === "병해" || kind === "해충") return empty("병해·해충");
  if (/^정상/.test(cause)) return empty("정상", { notice: "사진에서는 병해충이 보이지 않습니다. 지금은 약·비료를 더하지 마세요." });

  const rule = findRule(cause);
  if (!rule) {
    return {
      cause,
      key: "해당 없음",
      skipped: false,
      no_standalone: false,
      check_first: false,
      notice: "이 원인에 맞는 농자재를 카탈로그에서 찾지 못했습니다. 포장 라벨과 농협·농업기술센터에 확인하세요.",
      products: [],
      candidates: [],
    };
  }

  const crop = collapse(input.crop);
  const allowed: MakerEntry[] = [];
  for (const name of rule.products) {
    const entry = getMakerEntry(name);
    if (!entry) continue; // 카탈로그에 없는 이름은 추천하지 않는다 (오탈자 방지)
    if (isPestControl(entry)) continue; // 병해·해충 관리 자재·농약 제외
    if (!isRecommendMaker(entry.maker)) continue; // 2026-12-21: 도프·한국농자재·부성바이오만 노출
    if (!cropAllowed(entry.crops, crop)) continue;
    allowed.push(entry);
  }
  // 자사몰(kaftv24.cafe24.com)에서 바로 살 수 있는 제품을 먼저 보여 준다(같은 순위 안에서는 규칙 순서 그대로)
  allowed.sort((a, b) => Number(!!SHOP_URLS[b.name]) - Number(!!SHOP_URLS[a.name]));
  const candidates = allowed.map((e) => e.name);
  const products: CauseMaterialProduct[] = [];
  for (const entry of allowed) {
    if (products.length >= 2) break;
    const rec = toProduct(entry, cause, crop);
    if (rec) products.push(rec);
  }

  return {
    cause,
    key: rule.key,
    skipped: false,
    no_standalone: !!rule.no_standalone,
    check_first: !!rule.check_first,
    notice: rule.notice ?? null,
    products,
    candidates,
  };
}

/** 진단 후보 여럿에서 자재 추천을 모은다 — 원인별 상위 2개, 전체 중복 제거 후 상위 4개 */
export function collectMaterialRx(
  causes: Array<{ name: string; kind?: string | null; confidence?: number | null }>,
  opts: { crop?: string | null; farmType?: string | null; month?: number | null }
): { products: CauseMaterialProduct[]; notices: Array<{ for_cause: string; notice: string }>; plans: CauseMaterialPlan[] } {
  const plans: CauseMaterialPlan[] = [];
  const products: CauseMaterialProduct[] = [];
  const notices: Array<{ for_cause: string; notice: string }> = [];
  const seen = new Set<string>();
  for (const c of causes) {
    if (c.kind === "병해" || c.kind === "해충") continue;
    if (typeof c.confidence === "number" && c.confidence < 15) continue;
    const plan = matchCauseMaterials({
      crop: opts.crop,
      causeName: c.name,
      kind: c.kind,
      farmType: opts.farmType,
      month: opts.month,
      confidence: c.confidence,
    });
    plans.push(plan);
    if (plan.notice) notices.push({ for_cause: c.name, notice: plan.notice });
    for (const p of plan.products) {
      if (seen.has(p.name)) continue;
      seen.add(p.name);
      if (products.length < 4) products.push(p);
    }
  }
  return { products, notices, plans };
}
