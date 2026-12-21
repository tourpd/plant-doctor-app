// 한국농수산TV 몰(kaftv24.cafe24.com) 상품 상세 이미지에서 확인한 내용 — 2026-12-20 확인
// 상세 페이지 본문이 이미지로만 되어 있어, 이미지 안의 사용방법 표를 읽은 그대로 옮겼다.
// 2026-12-21: 오가노썰 20S 는 ㈜부성바이오가 국내에 수입·판매한다(부성바이오가 AFEPASA 제품을 공급 — 외부 판매처 표기 '부성바이오 오가노썰'로 확인).
import type { MakerEntry } from "../makerProducts";

export const SHOP_CATALOG: MakerEntry[] = [
  {
    name: "아즈모엠지",
    aliases: ["아즈모 엠지", "AZUMO-MG", "AZUMO MG", "아즈모엠지 1kg", "아즈모엠지1kg", "아즈모엠지 1키로", "아즈모"],
    maker: "㈜부성바이오 (수입·판매) · AFEPASA(스페인) 제조",
    category: "유기농업자재(병해관리용)",
    ingredient: "황 80% + 보조제 20% (미세입자 수화제·입상수화제) · 유기농업자재 공시-2-4-156 · 수입원산지 AFEPASA SPAIN",
    source: "한국농수산TV 몰(kaftv24.cafe24.com) 상품 상세 이미지 사용방법 표 · 유기농업자재 공시-2-4-156",
    crops: "과수류(휴면기·생육기), 채소류, 화훼류, 수도작",
    uses: [
      { way: "채소류 · 생육기 — 잎에 뿌리기(엽면시비): 물 25말당 500g", dilution_x: 1000, per_10a_amount: null, per_10a_unit: null, timing: "엽면시비: 물 25말당 500g 희석하여 살포" },
      { way: "채소류 · 생육기 — 물 줄 때(토양관주): 200평당 1kg", dilution_x: null, per_10a_amount: 1.5, per_10a_unit: "kg", timing: "토양관주: 200평당 1kg을 물에 희석하여 처리 (10a=300평 환산 1.5kg)" },
      { way: "채소류 · 분포 준비시(원문 표기) — 밭 만들기: 200평당 5kg 처리 후 경운", dilution_x: null, per_10a_amount: 7.5, per_10a_unit: "kg", timing: "200평당 5kg 처리 후 경운 (10a=300평 환산 7.5kg)" },
      { way: "과수류 · 휴면기 — 잎에 뿌리기(살포): 물 25말당 2kg", dilution_x: 250, per_10a_amount: null, per_10a_unit: null, timing: "물 25말당 2kg 희석하여 살포" },
      { way: "과수류 · 생육기 — 잎에 뿌리기(살포): 물 25말당 500g", dilution_x: 1000, per_10a_amount: null, per_10a_unit: null, timing: "물 25말당 500g 희석하여 살포" },
      { way: "화훼류 · 생육기 — 잎에 뿌리기(엽면시비): 물 25말당 500g", dilution_x: 1000, per_10a_amount: null, per_10a_unit: null, timing: "엽면시비: 물 25말당 500g 희석하여 살포" },
      { way: "수도작 · 생육기 — 잎에 뿌리기(엽면시비): 물 25말당 500g", dilution_x: 1000, per_10a_amount: null, per_10a_unit: null, timing: "엽면시비: 물 25말당 500g 희석하여 살포" },
    ],
    powder: true,
    caution:
      "살포 시 반드시 마스크와 작업복을 착용하고 눈이나 피부에 닿지 않도록 주의하세요 · 동제, 기계유, 석회유황합제, 석회보르도액 등 알칼리 농자재와는 혼용하지 마세요 · 남은 제품은 잘 밀봉하여 어린이 손이 닿지 않는 곳에 보관하세요 · 직사광선을 피해 서늘하고 습하지 않은 곳에 보관하세요 (공시-2-4-156)",
  },
  {
    name: "오가노썰 20S",
    aliases: ["오가노셀 20S", "오가노썰 20s", "ORGANOSUL 20S", "오가노셀", "오가노썰", "오가노썰 20s 1리터", "오가노썰 1리터", "오가노썰 1L"],
    maker: "㈜부성바이오 (수입·판매) · AFEPASA(스페인) 제조",
    category: "영양제",
    ingredient: "황(S) 20.00%, 질소 0.45%, 인(P2O5) 0.30%, 칼륨(K2O) 4.10%, 유기물 44.50%(휴믹산 3.45%·풀빅산 24.85%), 유기탄소 25.80%, 각종 미량요소",
    source: "한국농수산TV 몰(kaftv24.cafe24.com) 상품 상세 이미지 사용방법 표",
    crops: "모든 작물",
    uses: [
      { way: "물 줄 때 섞어 주기(토양관주): 1L를 물에 희석하여 300~500평 관주", dilution_x: null, per_10a_amount: null, per_10a_unit: null, timing: "1L을 물에 희석하여 300평~500평 관주" },
      { way: "잎에 뿌리기(엽면시비): 1L를 물 25~50말로 희석(500~1,000배)", dilution_x: 1000, per_10a_amount: null, per_10a_unit: null, timing: "1L를 물 25~50말(500~1,000배)로 희석하여 살포" },
    ],
    caution: "박과작물은 소량의 시험 후 사용할 것을 권장합니다 (상세 이미지 표기 그대로)",
  },
];
