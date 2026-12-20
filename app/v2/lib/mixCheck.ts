// app/v2/lib/mixCheck.ts
// 농약·영양제·자재의 "혼용(같이 쳐도 되는지)" 여부.
// 제품 자료에 적힌 글자만으로 판단하고, 적혀 있지 않으면 "확인 전"으로 둔다 — 추측으로 혼용 가능/불가를 만들지 않는다.

export type MixStatus = "warning" | "allowed" | "unknown";

export type MixCheck = {
  status: MixStatus;
  headline: string; // 큰 제목
  detail: string; // 보조 설명 (없으면 "")
  quotes: string[]; // 자료 원문 그대로
  source: string; // 어디에 적힌 글자인지
};

/** 혼용 이야기가 나오는 문장인가 */
const MIX_WORD_RE = /(혼용|혼합|섞어|섞지|섞을|섞는|병용|함께\s*(?:써|쓰|사용|살포|뿌리|치))/;

/** 같이 쓰면 안 되는 농자재 이름 (혼용이라는 말 없이 적힌 경우까지 잡으려고) */
const AGENT_RE = /(알칼리|석회\s*유황|석회유황|석회\s*보르도|석회보르도|보르도액|기계유|구리제|동제|유황|칼슘|황산계|인산계)/;

/** 혼용과 관계있는 말(금지·주의·가능·시험 등) — "물 20L에 20ml 혼용" 같은 단순 희석 안내는 거른다 */
const CUE_RE =
  /(금지|불가|불허|가능|주의|피하|삼가|하지\s*(?:마|말)|마세요|마십시오|말라|하지\s*않|쓰지\s*않|사용하지\s*않|테스트|시험|확인|효과|증진|좋|괜찮|문제|어려움|섞어|섞은|섞을|섞지|섞는|빠른\s*시간|즉시|바로|2주|14일|우려|장해|최소량|혼용하|혼합하|섞으십시오)/;

/** 섞지 말라고 적힌 문장 (금지·불가·주의) */
const PROHIBIT_RE =
  /(?:(?:혼용|혼합)\s*(?:은|는|이|을|도)?\s*(?:금지|불가|불허|하지\s*(?:마|말)|말\s*것|말라|금합니다|금하며|금함|할\s*수\s*없|않(?:도록|게|습니다|는다))|(?:혼용|혼합|섞어|함께)[^.]{0,20}?하지\s*(?:마|말)|(?:혼용|혼합|섞어|함께)[^.]{0,16}?(?:사용하지|쓰지)\s*(?:않|말)|(?:혼용|혼합)[^.]{0,12}?(?:피하|삼가|하지\s*말)|섞지\s*(?:마|말)|섞으면\s*안|섞을\s*수\s*없|섞는\s*(?:것)?\s*(?:을|은)?\s*(?:금지|피)|피하는\s*게\s*좋|(?:혼용|혼합)\s*(?:후|시)[^.]{0,24}(?:빠른\s*시간|즉시|바로\s*사용)|(?:살포|사용)\s*2주\s*(?:전|후)|2주\s*(?:전|후)에\s*(?:사용|살포|처리)|2주\s*(?:간격|정도\s*간격))/;

/** 섞어 써도 된다고 적힌 문장 */
const ALLOW_RE =
  /(?:(?:혼용|혼합|병용)\s*(?:은|는|이|을|도)?\s*(?:사용|살포|처리)?\s*(?:이|도)?\s*(?:가능|할\s*수\s*있|해도|괜찮)|(?:혼용|혼합)\s*하여\s*(?:사용|살포|쓰|뿌리|처리|시비)|(?:섞어|섞어서)\s*(?:쓸\s*수\s*있|쓰셔도|사용\s*가능|뿌릴\s*수\s*있|도\s*괜찮|도\s*좋)|함께\s*(?:써도|사용\s*가능|살포\s*가능|사용\s*할\s*수)|작물보호제와\s*혼용|약제살포시\s*(?:단용\/)?혼용|혼용으로\s*사용시|충제와\s*혼용\s*가능|(?:혼용|혼합|섞어|함께)[^.]{0,24}?(?:효과(?:가|를)?\s*(?:좋|증진|극대화|높|나타|볼\s*수|보실|기대)|효과적|시너지|최고의\s*효과|권장))/;

/** "물 2,000L에 혼합하여 사용"처럼 물에 타라는 뜻의 희석 안내 (혼용 정보가 아니다) */
const DILUTE_RE = /물\s*[\d,~]+\s*(?:L|ℓ|리터|말)\s*(?:에|당|로)\s*.{0,24}(?:혼합|혼용|희석)|(?:L|ℓ|리터)\s*에\s*(?:혼합|혼용)\s*하여\s*사용/;

/** 자료 글을 문장 단위로 나눈다 (" · ", 줄바꿈, "1. " 번호, 문장 끝. 표는 "|" 칸을 나누고 " / " 줄바꿈은 빈칸으로 잇는다) */
export function splitSentences(text: string, _splitSlash = false): string[] {
  let t = text.replace(/\r/g, "").replace(/\s*·\s*/g, "\n");
  t = t.replace(/([.!?])\s*\d+\.\s+/g, "$1\n").replace(/(^|\s)\d+\.\s+/g, "\n");
  t = t.replace(/\s*\|\s*/g, "\n").replace(/\s+\/\s+/g, " ");
  return t
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim().replace(/^[-•·/|]\s*/, "").replace(/[|.。\s]+$/g, ""))
    .filter((s) => s.length >= 4);
}

/** 표 글처럼 긴 문장은 혼용 이야기가 있는 부분만 잘라 보여 준다 (앞뒤가 잘렸으면 …) */
function quoteOf(s: string): string {
  if (s.length <= 120) return s;
  const cut = /(혼용|혼합|섞|알칼리|석회유황|석회보르도|기계유|구리제|동제|유황|칼슘|황산계|인산계)/.exec(s);
  const at = cut ? cut.index : 0;
  const a = Math.max(0, at - 30);
  const b = Math.min(s.length, at + 80);
  const out = s.slice(a, b).trim();
  return `${a > 0 ? "…" : ""}${out}${b < s.length ? "…" : ""}`;
}

function warnHeadline(quotes: string[]): string {
  const t = quotes.join(" ");
  if (/알칼리/.test(t)) return "혼용 주의 — 알칼리성 농자재 등 혼용 금지";
  const agents: string[] = [];
  if (/석회|보르도/.test(t)) agents.push("석회유황·보르도액");
  if (/기계유/.test(t)) agents.push("기계유");
  if (/동제|구리/.test(t)) agents.push("동제·구리제");
  if (/칼슘/.test(t)) agents.push("칼슘제");
  if (/황산/.test(t)) agents.push("황산계");
  if (/인산/.test(t)) agents.push("인산계");
  if (/유황/.test(t)) agents.push("유황");
  if (agents.length) return `혼용 주의 — ${agents.join("·")}와 혼용 금지`;
  return "혼용 주의 — 섞기 전에 아래 자료 원문을 확인하세요";
}

/**
 * 제품의 주의사항·사용법 글에서 혼용 여부를 판단한다.
 * - 금지·주의 문장이 있으면 warning (원문 그대로)
 * - "혼용 가능" 같은 문장만 있으면 allowed (원문 그대로)
 * - 아무것도 없으면 unknown ("확인 전")
 */
export function checkMix(input: {
  caution?: string | null;
  note?: string | null;
  mix?: string | null;
  timings?: (string | null | undefined)[];
  sourceLabel?: string | null;
}): MixCheck {
  const blocks: { text: string; table: boolean }[] = [];
  if (input.caution) blocks.push({ text: input.caution, table: false });
  if (input.mix) blocks.push({ text: input.mix, table: false });
  if (input.note) blocks.push({ text: input.note, table: false });
  for (const t of input.timings ?? []) if (t) blocks.push({ text: t, table: true });

  const source = (input.sourceLabel ?? "").trim();
  const seen = new Set<string>();
  const warn: string[] = [];
  const allow: string[] = [];
  const other: string[] = [];
  for (const b of blocks) {
    for (const s of splitSentences(b.text, b.table)) {
      const hasMixWord = MIX_WORD_RE.test(s);
      const hasAgent = AGENT_RE.test(s);
      const relevant = hasMixWord
        ? CUE_RE.test(s)
        : hasAgent && (PROHIBIT_RE.test(s) || /(?:2주|14일|간격|겹치|단독|단용)/.test(s));
      if (!relevant) continue;
      // "물 2,000L에 혼합하여 사용"처럼 물에 타라는 뜻의 희석 안내는 혼용 정보가 아니다
      if (DILUTE_RE.test(s) && !PROHIBIT_RE.test(s)) continue;
      const q = quoteOf(s);
      if (seen.has(q)) continue;
      seen.add(q);
      if (PROHIBIT_RE.test(s)) warn.push(q);
      else if (ALLOW_RE.test(s)) allow.push(q);
      else other.push(q);
    }
  }

  if (warn.length > 0 || other.length > 0) {
    return {
      status: "warning",
      headline: warn.length > 0 ? warnHeadline(warn) : "혼용 주의 — 섞기 전에 아래 자료 원문을 확인하세요",
      detail: allow.length > 0 ? "자료에 혼용 가능 문구도 있으나, 아래 금지·주의 문구를 먼저 확인하세요" : "",
      quotes: [...warn, ...other, ...allow].slice(0, 4),
      source,
    };
  }
  if (allow.length > 0) {
    return {
      status: "allowed",
      headline: "혼용 가능 — 자료에 혼용할 수 있다고 적혀 있음",
      detail: "",
      quotes: allow.slice(0, 3),
      source,
    };
  }
  return {
    status: "unknown",
    headline: "농약 혼용: 확인 전",
    detail: "공식 자료에 혼용 표시 없음 (라벨 확인 또는 소량 시험 후 혼용 권장)",
    quotes: [],
    source,
  };
}
