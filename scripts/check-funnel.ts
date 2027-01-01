// scripts/check-funnel.ts
// 회귀 시험: 포토닥터 매출 퍼널 3곳 (2027-01-01)
//  ① 약·영양제 사용법 화면 '바로 구매' — 자사몰 22종 이름 찾기(shopProductFor)
//  ② 저장 화면 DOF 광고 카드 — 분류가 '살충제'·'살균제'가 아니어도 해충/병해 키워드로 매칭(recommendFor)
//  ③ 원인 추천 몰 링크 — 비대·당도·착색 규칙에 케이플러스(몰 93) 연결, 철·미량요소 결핍은 억지로 끼우지 않음
// 실행(예):
//   ./node_modules/.bin/tsc scripts/check-funnel.ts --outDir <임시폴더> --module commonjs --target es2020 \
//     --esModuleInterop --skipLibCheck --moduleResolution node --resolveJsonModule --strict false
//   node <임시폴더>/scripts/check-funnel.js
import { SHOP_URLS, SHOP_IMAGES, SHOP_PRICES, shopProductFor } from "../app/v2/lib/shopBuy";
import { recommendFor } from "../app/v2/lib/logic";
import { matchCauseMaterials } from "../app/v2/lib/causeMaterials";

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

// ───────────── ① 사용법 화면 '바로 구매' ─────────────
check("SHOP_URLS 22종", Object.keys(SHOP_URLS).length === 22, String(Object.keys(SHOP_URLS).length));
check("SHOP_IMAGES 22종 · 키 일치", Object.keys(SHOP_IMAGES).length === 22 && Object.keys(SHOP_URLS).every((k) => k in SHOP_IMAGES));
check("SHOP_PRICES 22종 · 키 일치", Object.keys(SHOP_PRICES).length === 22 && Object.keys(SHOP_URLS).every((k) => k in SHOP_PRICES));
for (const name of Object.keys(SHOP_URLS)) {
  const sp = shopProductFor(name);
  check(
    `shopProductFor("${name}") → 몰 링크·사진·가격`,
    !!sp && sp.url === SHOP_URLS[name] && sp.image === SHOP_IMAGES[name] && /^\d{1,3}(,\d{3})*원$/.test(sp.price_text) && sp.url.startsWith("https://kaftv24.cafe24.com/product/"),
    sp ? JSON.stringify(sp) : "null"
  );
}
{
  const a = shopProductFor("아미65");
  check("아미65 → 판매가 22,000원 · 126", !!a && a.price_text === "22,000원" && a.url.includes("/126/"), a ? a.url : "");
  const b = shopProductFor("아미65 500ml");
  check("'아미65 500ml'(용량 붙음)도 같은 상품", !!b && b.name === "아미65", b ? b.name : "null");
  const c = shopProductFor("싹쓰리충 골드");
  check("싹쓰리충 골드 → 119 (싹쓰리충 아님)", !!c && c.name === "싹쓰리충 골드" && c.url.includes("/119/"), c ? c.url : "null");
  check("켈팍 → 82 새 슬러그", !!shopProductFor("켈팍") && shopProductFor("켈팍")!.url.includes("켈팍-1리터-정식-직후/82/"), shopProductFor("켈팍")?.url ?? "");
  check("도프 초산칼슘 → 130 새 슬러그(칼슘함량)", !!shopProductFor("도프 초산칼슘") && shopProductFor("도프 초산칼슘")!.url.includes("칼슘함량-32"), shopProductFor("도프 초산칼슘")?.url ?? "");
  check("싹쓰리충 골드 → 119 새 슬러그(싹쓰리충-골드)", !!shopProductFor("싹쓰리충 골드") && shopProductFor("싹쓰리충 골드")!.url.includes("싹쓰리충-골드-500ml"), shopProductFor("싹쓰리충 골드")?.url ?? "");
  // 자사몰에 없는 일반 농약·다른 이름은 구매 버튼을 만들지 않는다
  for (const no of ["다이센엠45", "만루포", "아미노캡 플러스", "켈팍 플러스", "싹쓰리", "도프미네랄", "과커요", "홍고추깔파워", "", null, undefined]) {
    check(`shopProductFor(${JSON.stringify(no)}) → null (몰 22종 아님)`, shopProductFor(no as string | null | undefined) === null, String(shopProductFor(no as string | null | undefined)));
  }
}

// ───────────── ② 저장 화면 DOF 광고 카드 ─────────────
const names = (cat: string | undefined, mode: "농사" | "텃밭" | "베란다" = "농사") => recommendFor(cat, mode).map((p) => p.name);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
check("살충제(농사) → 싹쓰리충·싹쓰리충 골드", same(names("살충제"), ["싹쓰리충", "싹쓰리충 골드"]), JSON.stringify(names("살충제")));
check("살충제(텃밭) → 싹쓰리충 골드 1종", same(names("살충제", "텃밭"), ["싹쓰리충 골드"]), JSON.stringify(names("살충제", "텃밭")));
check("살균제 → 멸규니", same(names("살균제"), ["멸규니"]), JSON.stringify(names("살균제")));
check(
  "싹쓰리충 분류(친환경 해충 관리…) → 싹쓰리충 카드",
  same(names("친환경 해충 관리(진딧물·담배거세미나방·파밤나방)"), ["싹쓰리충", "싹쓰리충 골드"]),
  JSON.stringify(names("친환경 해충 관리(진딧물·담배거세미나방·파밤나방)"))
);
check("싹쓰리충 골드 분류(유기농업자재(해충 관리)) → 해충 카드", same(names("유기농업자재(해충 관리)"), ["싹쓰리충", "싹쓰리충 골드"]), JSON.stringify(names("유기농업자재(해충 관리)")));
check("멸규니 분류(유기농업자재(병해)) → 멸규니 카드", same(names("유기농업자재(병해)"), ["멸규니"]), JSON.stringify(names("유기농업자재(병해)")));
check("친환경 병해 관리(…) → 멸규니 카드", same(names("친환경 병해 관리(잎에 뿌리기)"), ["멸규니"]), JSON.stringify(names("친환경 병해 관리(잎에 뿌리기)")));
check("영양제 → 광고 카드 없음", same(names("영양제"), []), JSON.stringify(names("영양제")));
check("비료 → 광고 카드 없음", same(names("비료"), []), JSON.stringify(names("비료")));
check("제초제 → 광고 카드 없음", same(names("제초제"), []), JSON.stringify(names("제초제")));
check("category 없음 → 광고 카드 없음", same(names(undefined), []), JSON.stringify(names(undefined)));
{
  const cards = recommendFor("유기농업자재(해충 관리)", "농사");
  check(
    "광고 카드 링크·사진 3종(118·119·127) + 119 새 슬러그",
    cards[0].url.includes("/118/") && cards[0].image === "/products/118.webp" && cards[1].url.includes("싹쓰리충-골드-500ml-유기농-살충제/119/") && cards[1].image === "/products/119.webp",
    JSON.stringify(cards)
  );
  const mel = recommendFor("유기농업자재(병해)", "농사")[0];
  check("멸규니 카드 127 · 사진 127.webp", !!mel && mel.url.includes("/127/") && mel.image === "/products/127.webp", JSON.stringify(mel));
}

// ───────────── ③ 원인 추천 몰 링크 ─────────────
{
  const plan = matchCauseMaterials({ crop: "고추", causeName: "비대·당도·착색", kind: "생리장해" });
  const first = plan.products[0];
  check("비대·당도·착색(고추) → 첫 추천 케이플러스", plan.key === "비대·당도·착색" && !!first && first.name === "케이플러스", JSON.stringify(plan.products.map((p) => p.name)));
  check("케이플러스 → 자사몰 93 링크·사진", !!first && (first.shop_url ?? "").includes("/93/") && first.image_url === "/products/93.webp", JSON.stringify(first));
  check("비대·당도·착색 후보에 케이플러스·과커요·홍고추깔파워", plan.candidates.includes("케이플러스") && plan.candidates.includes("과커요") && plan.candidates.includes("홍고추깔파워"), JSON.stringify(plan.candidates));
  const planRice = matchCauseMaterials({ crop: "벼", causeName: "비대·당도·착색", kind: "생리장해" });
  check("비대·당도·착색(벼) → 케이플러스 유지", planRice.products[0]?.name === "케이플러스", JSON.stringify(planRice.products.map((p) => p.name)));
}
{
  const fe = matchCauseMaterials({ crop: "마늘", causeName: "철 결핍", kind: "생리장해" });
  check("철 결핍 → 도프미네랄(몰 미등록) 그대로, 구매 링크 없음", fe.products[0]?.name === "도프미네랄" && !fe.products.some((p) => p.shop_url), JSON.stringify(fe.products.map((p) => [p.name, p.shop_url ?? null])));
  check("철 결핍 → 후보에 몰 상품 억지로 없음", fe.candidates.length === 1 && fe.candidates[0] === "도프미네랄", JSON.stringify(fe.candidates));
  const micro = matchCauseMaterials({ crop: "마늘", causeName: "미량요소 결핍", kind: "생리장해" });
  check("미량요소 결핍 → 도프미네랄(몰 미등록) 그대로, 구매 링크 없음", micro.products[0]?.name === "도프미네랄" && !micro.products.some((p) => p.shop_url), JSON.stringify(micro.products.map((p) => [p.name, p.shop_url ?? null])));
  const cu = matchCauseMaterials({ crop: "고추", causeName: "칼슘 결핍", kind: "생리장해" });
  check("칼슘 결핍(기존 정상) → 메가파워칼40·하이CaO 23 구매 링크 유지", cu.products[0]?.name === "메가파워칼40" && (cu.products[0]?.shop_url ?? "").includes("/141/") && cu.products[1]?.name === "하이CaO 23", JSON.stringify(cu.products.map((p) => p.name)));
}

console.log(`\nfunnel tests: ${total}, failed: ${failures}`);
if (failures > 0) process.exit(1);
