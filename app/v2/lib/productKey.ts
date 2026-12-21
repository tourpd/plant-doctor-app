// app/v2/lib/productKey.ts
// 제품 이름 비교용 열쇠. 라벨 앞면을 AI가 읽으면 "도프 아미65 500ml"처럼
// 제조사명·용량이 붙어 오는데, 공식 자료의 상표명은 "아미65"라서 글자 그대로
// 비교하면 매칭이 통째로 버려진다. 비교하기 전에 양쪽 이름에서 같은 것을 떼어 낸다.
//  - 띄어쓰기·기호
//  - 제조사 표기: (주), ㈜, 주식회사, 제조사 이름(인자 또는 도프·한국농자재)
//  - 용량·단위: 500ml, 1L, 20kg, 500g, 1kg, 3포, 1병, 1통, 2개입, x2 …
// 상표 이름 속 숫자("아미65"의 65)는 단위가 붙지 않았으므로 지우지 않는다.

/** 제조사로 흔히 붙어 오는 이름들 (findMakerProducts 제조사 자료 기준) */
const KNOWN_MAKERS = [
  "도프",
  "도프아그로",
  "한국농자재",
  // 2026-12-21: 코리아아그로는 포토닥터에서 쓰지 않는다(카탈로그 제외)
  "휴바이옴",
  "휴바스코리아",
  "휴바스",
  "제이아그로",
  "부성바이오",
  "하이파케미컬",
  "하이파",
  "프리막",
  "누림",
  "와성원예",
  "포미나",
];

/** (주)·㈜·주식회사 같은 회사 표기 */
const COMPANY_MARK = /\(주\)|\(유\)|\(합\)|㈜|㈔|주식회사|유한회사|합자회사|농업회사법인/g;

/** 숫자 뒤에 붙은 용량·단위·포장 단위. 뒤에 글자가 이어지면(포도·병해 등) 빼지 않는다 */
const AMOUNT = /\d+(?:[.,]\d+)?\s*(?:ml|㎖|mL|ML|mℓ|l|ℓ|리터|kg|㎏|g|그램|mg|톤|t|포|병|통|개|캔|봉|팩|박스|입)(?![가-힣a-zA-Z0-9])/gi;

/** "500ml×2", "x2", "*2" 같은 묶음 표시 */
const BUNDLE = /[×xX*]\s*\d+/g;

const normLoose = (v: string): string =>
  v
    .replace(COMPANY_MARK, " ")
    .replace(/[()[\]{}<>「」『』【】"'`~!@#$%^&*_=+\\|;:,/?.·•]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * 제품 이름에서 용량·제조사명을 뗀 비교용 열쇠.
 * 예) cleanProductKey("도프 아미65 500ml", "㈜도프") === "아미65"
 */
export function cleanProductKey(rawName: string, maker?: string | null): string {
  let v = (rawName ?? "").normalize("NFKC");
  v = v.replace(COMPANY_MARK, " ");
  const makers: string[] = [...KNOWN_MAKERS];
  if (maker) {
    const m = maker.replace(COMPANY_MARK, " ").replace(/\(.*?\)/g, " ").trim();
    if (m.length >= 1) makers.push(m);
  }
  for (const m of makers) {
    const mm = normLoose(m).replace(/\s+/g, "");
    if (mm.length < 1) continue;
    // 띄어쓰기가 있어도 떨어지는 "도 프"까지는 잡지 않는다
    v = v.replace(new RegExp(m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*", "gi"), " ");
    v = v.replace(new RegExp(mm.split("").join("\\s*") + "\\s*", "gi"), " ");
  }
  v = v.replace(BUNDLE, " ");
  v = v.replace(AMOUNT, " ");
  // NFKC가 ㈜를 "(주)"로 바꾸는 경우가 있어 한 번 더
  v = v.replace(COMPANY_MARK, " ");
  return normLoose(v).replace(/\s+/g, "");
}

/** 살충·살균·제초(작물보호제)는 PLS 안전을 위해 이름이 정확히 같을 때만 붙인다 */
export function isPesticideCategory(category: string | null | undefined): boolean {
  return /살충|살균|제초|살비|살선충|농약/.test(category ?? "");
}
