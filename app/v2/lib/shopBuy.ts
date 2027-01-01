// app/v2/lib/shopBuy.ts
// 자사몰(kaftv24.cafe24.com)에서 판매 중인 22종 — 상품 주소·대표 사진·판매가와
// "제품 이름 → 자사몰 상품" 찾기. 화면(클라이언트)에서도 가볍게 쓸 수 있게 의존성이 없다.

// 확인된 자사몰(kaftv24.cafe24.com) 상품 링크만 — 농약 링크는 없다.
// 2026-12-21 자사몰 상품 목록(93종)·상세 주소 직접 확인. 대표 상품(작은 용량) 상세 페이지로 보낸다.
// 상품: 126 아미65 500ml · 118 싹쓰리충 · 127 멸규니 500ml · 135 총나와 500ml · 119 싹쓰리충 골드 500ml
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
  "싹쓰리충 골드": "https://kaftv24.cafe24.com/product/싹쓰리충-골드-500ml-유기농-살충제/119/",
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
  "도프 초산칼슘": "https://kaftv24.cafe24.com/product/칼슘함량-32-도프-초산칼슘-10kg/130/",
  "켈팍":
    "https://kaftv24.cafe24.com/product/모종-활착·뿌리발근-촉진용-해조추출물-켈팍-1리터-정식-직후/82/",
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

// 자사몰 22종 판매가(원) — 2027-01-01 카페24 상품 페이지 실측(배송비 별도).
export const SHOP_PRICES: Record<string, number> = {
  "아미65": 22000,
  "싹쓰리충": 33000,
  "멸규니": 33000,
  "총나와": 14300,
  "싹쓰리충 골드": 30000,
  "플라워나라": 22000,
  "씨에스타": 33000,
  "메가파워칼40": 28000,
  "아미 칼붕마": 16500,
  "하이CaO 23": 33000,
  "청명탄": 16500,
  "육묘짱": 11000,
  "배추 결구대장": 10000,
  "멀티피드 부스터": 22000,
  "도프 초산칼슘": 55000,
  "켈팍": 49500,
  "케이플러스": 27500,
  "하이파 멀티피드": 154000,
  "아미노캡": 20000,
  "멀티코트": 176000,
  "아즈모엠지": 19800,
  "오가노썰 20S": 20000,
};

export type ShopProduct = {
  name: string; // SHOP_URLS 키 (카탈로그 제품명)
  url: string;
  image?: string;
  price?: number;
  price_text: string;
};

const normShopName = (v: string): string => String(v ?? "").toLowerCase().replace(/[\s()/·._,-]+/g, "");

/**
 * 제품 이름(사용법 화면의 product_name)으로 자사몰 22종 중 같은 상품을 찾는다.
 * 이름이 정확히 같거나, "아미65 500ml"처럼 뒤에 용량만 붙은 경우만 인정한다.
 * (다른 농약 이름이 우연히 일부만 겹쳐 잘못 연결되는 것을 막기 위해 부분 일치는 쓰지 않는다)
 */
export function shopProductFor(rawName: string | null | undefined): ShopProduct | null {
  const q = normShopName(rawName ?? "");
  if (q.length < 2) return null;
  let hit: string | null = null;
  for (const key of Object.keys(SHOP_URLS)) {
    const nk = normShopName(key);
    if (!nk) continue;
    if (q === nk) {
      hit = key;
      break;
    }
    const rest = q.startsWith(nk) ? q.slice(nk.length) : "";
    if (rest && /^([0-9]+(\.[0-9]+)?(ml|l|kg|g|리터|킬로|키로)?)+$/.test(rest)) {
      hit = key;
    }
  }
  if (!hit) return null;
  const price = SHOP_PRICES[hit];
  return {
    name: hit,
    url: SHOP_URLS[hit],
    image: SHOP_IMAGES[hit],
    price,
    price_text: typeof price === "number" ? `${price.toLocaleString("ko-KR")}원` : "",
  };
}
