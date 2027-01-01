// app/v2/lib/crop.ts
// 작물 이름 맞추기. 글자가 "포함"되기만 하면 같은 작물로 보던 방식은
// 배→배추, 감→감자, 무→무화과처럼 엉뚱한 작물의 사용법을 내보냈다.
// 여기서는 이름이 정확히 같을 때만 같은 작물로 본다. 애매하면 "모름"이 틀린 답보다 낫다.

const strip = (v: string): string => v.replace(/\s+/g, "");

/** 농민이 흔히 쓰는 이름 → 등록 자료의 작물 이름 */
const ALIAS: Record<string, string[]> = {
  대파: ["파"],
  실파: ["파", "쪽파"],
  풋고추: ["고추"],
  청양고추: ["고추"],
  홍고추: ["고추"],
  건고추: ["고추"],
  꽈리고추: ["고추"],
  파프리카: ["단고추류"],
  피망: ["단고추류"],
  단고추: ["단고추류"],
  깻잎: ["들깨(잎)"],
  잎들깨: ["들깨(잎)"],
  키위: ["참다래"],
  단감: ["감"],
  브로콜리: ["꽃양배추"],
  콜라비: ["순무양배추"],
  논벼: ["벼"],
  쌀: ["벼"],
  귤: ["감귤"],
};

/** 등록 자료의 작물 칸 하나가 가리키는 작물 이름들. "감(단감 포함)" → 감, 단감 */
export function regCropNames(reg: string): string[] {
  const n = strip(reg);
  if (!n) return [];
  const m = n.match(/^([^()]+)\((.+)\)$/);
  if (m) {
    if (m[2].includes("포함")) return [m[1], ...m[2].replace(/포함/g, "").split(/[,、·]/).filter(Boolean)];
    return [n, m[1]]; // "들깨(잎)" → 들깨(잎), 들깨
  }
  const parts = n.split(/[·,、/]/).filter(Boolean);
  if (parts.length > 1) return parts.map((p) => p.replace(/등.*$/, "")).filter(Boolean);
  return [n];
}

/** 농민이 밭에 적은 작물 칸이 가리키는 이름들. "상추, 고추" → 상추, 고추 */
export function myCropNames(mine: string): string[] {
  const out: string[] = [];
  for (const raw of mine.split(/[,、·/\s]+/)) {
    let c = strip(raw).replace(/\(.*?\)/g, "").replace(/^(노지|시설|하우스|햇)/, "");
    if (!c) continue;
    if (c.length > 2 && c.endsWith("마늘")) c = "마늘"; // 홍산마늘·난지형마늘
    out.push(c, ...(ALIAS[c] ?? []));
  }
  return Array.from(new Set(out));
}

/** 공식 등록 자료(PSIS 등)에 물어볼 작물 이름. 농민이 쓰는 별칭(파프리카→단고추류, 대파→파)은 등록 이름으로 바꾼다 */
export function registeredCropNames(mine: string): string[] {
  const out: string[] = [];
  for (const n of myCropNames(mine)) {
    if (ALIAS[n]) out.push(...ALIAS[n]);
    else out.push(n);
  }
  return Array.from(new Set(out));
}

/** 등록 작물 칸(reg)이 내 작물(mine)에 해당하는가 */
export function cropMatch(reg: string, mine: string): boolean {
  if (/모든작물|전작물|각종작물/.test(strip(reg))) return strip(mine).length > 0;
  const r = regCropNames(reg);
  const m = myCropNames(mine);
  return r.length > 0 && m.some((x) => r.includes(x));
}

/** 이름이 비슷하지만 같은 작물은 아닌 등록 작물 (농민에게 "혹시 이 작물인가요?"를 묻는 데 쓴다) */
export function similarCrops(regs: string[], mine: string): string[] {
  const m = myCropNames(mine);
  return Array.from(new Set(regs)).filter(
    (reg) => !cropMatch(reg, mine) && m.some((x) => strip(reg).includes(x) || regCropNames(reg).some((r) => r.length > 1 && x.includes(r)))
  );
}

/** 작물마다 밭 칸에 붙이는 그림(이모지). 마늘은 🧄, 고추는 🌶️ — 이름과 그림이 다르게 나오지 않게 한다 */
const CROP_EMOJI: Record<string, string> = {
  마늘: "🧄",
  고추: "🌶️",
  풋고추: "🌶️",
  청양고추: "🌶️",
  홍고추: "🌶️",
  건고추: "🌶️",
  꽈리고추: "🌶️",
  파프리카: "🫑",
  피망: "🫑",
  단고추: "🫑",
  딸기: "🍓",
  토마토: "🍅",
  방울토마토: "🍅",
  오이: "🥒",
  가지: "🍆",
  수박: "🍉",
  참외: "🍈",
  멜론: "🍈",
  호박: "🎃",
  애호박: "🎃",
  단호박: "🎃",
  감자: "🥔",
  고구마: "🍠",
  당근: "🥕",
  양파: "🧅",
  대파: "🌿",
  쪽파: "🌿",
  파: "🌿",
  배추: "🥬",
  양배추: "🥬",
  상추: "🥬",
  시금치: "🥬",
  브로콜리: "🥦",
  깻잎: "🌿",
  부추: "🌿",
  무: "🌱",
  옥수수: "🌽",
  벼: "🌾",
  보리: "🌾",
  밀: "🌾",
  콩: "🫘",
  팥: "🫘",
  사과: "🍎",
  배: "🍐",
  감귤: "🍊",
  귤: "🍊",
  포도: "🍇",
  복숭아: "🍑",
  자두: "🍑",
  매실: "🍑",
  체리: "🍒",
  대추: "🌰",
  밤: "🌰",
  참다래: "🥝",
  키위: "🥝",
  유자: "🍋",
  인삼: "🌿",
  도라지: "🌿",
  장미: "🌹",
};

/** 작물 이름에 맞는 그림(이모지). 모르는 작물은 🌱 */
export function cropEmoji(crop: string): string {
  const c = strip(crop ?? "");
  if (!c) return "🌱";
  if (CROP_EMOJI[c]) return CROP_EMOJI[c];
  for (const n of myCropNames(crop)) {
    if (CROP_EMOJI[n]) return CROP_EMOJI[n];
  }
  // "홍산마늘"·"제주감귤"처럼 이름 안에 작물 이름이 들어 있는 경우 (긴 이름부터)
  const keys = Object.keys(CROP_EMOJI).sort((a, b) => b.length - a.length);
  const hit = keys.find((k) => c.includes(k));
  return hit ? CROP_EMOJI[hit] : "🌱";
}
