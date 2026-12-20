// ㈜휴바이옴 — 공식 홈페이지는 2026-12-20 기준 확인되지 않음(도메인 없음).
// 아래 내용은 제조사가 발표한 제품 출시 기사(영농자재신문 newsfm.kr 2026-08-10, 2026-07-01)에 적힌 것만 옮겼다.
// 면적당 사용량·시기 등 기사에 없는 숫자는 적지 않았다.
import type { MakerEntry } from "../makerProducts";

export const HUBIOM_CATALOG: MakerEntry[] = [
  {
    name: "루테온",
    aliases: ["Rooteon", "휴바이옴 루테온"],
    maker: "㈜휴바이옴",
    category: "영양제",
    ingredient: "RCT(탄소반응기술) 7%, 질소전량 6%, 수용성인산 20%, 아연 0.77% (뉴트리엔 기술)",
    source: "영농자재신문(newsfm.kr) 2026-08-10 제품 출시 기사(제조사 발표)",
    crops: "과채류·근채류·엽채류·과수류·화훼류·육묘기·텃밭 전 작물",
    uses: [
      {
        way: "물 줄 때 섞어 주기(토양관주)",
        dilution_x: null,
        per_10a_amount: null,
        per_10a_unit: null,
        timing: "토양관주 처리 (기사에 면적당 사용량 없음 — 라벨 확인 필요)",
      },
      {
        way: "잎에 뿌리기(엽면살포)",
        dilution_x: 1000,
        per_10a_amount: null,
        per_10a_unit: null,
        timing: "500~1,000배 희석을 통한 엽면살포도 가능 (기사에는 횟수·시기 없음)",
      },
    ],
    caution: "제조사 공식 홈페이지·상세 사용표가 아직 확인되지 않았습니다. 포장 라벨의 사용량을 확인하세요.",
  },
];
