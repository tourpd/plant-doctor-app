// app/v2/lib/diagnosisRules.ts
// /api/v2/diagnose 응답 정리 규칙 (진단 프롬프트 v2.1)
//  - 뭉뚱그린 원인 이름(생리장해·환경 스트레스·수분 부족 …)을 구체 명칭으로 바로잡거나 지운다.
//  - 원인 후보 2~3개의 확률을 합 100으로 맞춘다 (1순위 90% 상한).
//  - 확신이 낮거나( <40 ) 1·2순위 차가 10%p 미만이면 'check_first' — 약·자재 추천을 접는다.
//  - 농민이 밭에서 10초면 직접 가릴 수 있는 현장 확인 문장을 3개 채운다.
// UI·시트 기록과 무관한 순수 함수만 둔다 (테스트하기 쉽게).

export type DiagKind = "병해" | "해충" | "생리장해" | "환경";
export const DIAG_KINDS: DiagKind[] = ["병해", "해충", "생리장해", "환경"];

export type RawCause = {
  name?: unknown;
  kind?: unknown;
  confidence?: unknown;
  why?: unknown;
  how_to_tell?: unknown;
  field_check?: unknown;
};

export type CleanCause = {
  name: string;
  kind: DiagKind;
  confidence: number;
  why: string;
  how_to_tell: string;
  field_check: string;
};

export type PrescriptionState = "ok" | "check_first" | "crop_mismatch" | "retake";

export const RETRY_RETAKE_MESSAGE =
  "사진으로는 원인을 특정하기 어렵습니다. 증상이 보이는 잎 뒷면과 포기 전체를 밝은 곳에서 가까이 다시 찍어 주세요.";

export const collapse = (v: unknown): string =>
  String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const escapeReg = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 작물 접두 제거: "고추 칼슘 결핍" → "칼슘 결핍". 띄어쓰기가 있을 때만 뗀다 ("배추좀나방" 보호) */
export function stripCropPrefix(name: string, crop?: string | null): string {
  const c = collapse(crop).replace(/\s+/g, "");
  if (!c) return name;
  const re = new RegExp(`^${escapeReg(c)}\\s+`);
  const out = name.replace(re, "").trim();
  return out.length >= 2 ? out : name;
}

/**
 * 뭉뚱그린 범주형 이름 — 후보에서 지운다 (서버 가드).
 * 구체 병명 / "○○ 결핍" / "저온 장해" / "건조 피해" 같은 "무엇이" 문제인지는 통과한다.
 */
export const VAGUE_NAME =
  /^(영양\s*(결핍|부족|불균형|과다)?|일반\s*생리(적)?\s*(장해|문제|스트레스)|생리(적)?\s*(장해|문제|스트레스)|환경(적)?\s*(스트레스|요인|문제|장해)|병해(충)?(\s*피해)?|해충(\s*피해)?|곰팡이병|세균병|바이러스병|원인\s*(미상|불명).*|기타|일시적\s*스트레스|(일반적인\s*)?(생육|생장)\s*상태|잎\s*마름병|뿌리\s*썩음병|수분\s*부족|벌레\s*피해|옥수수\s*나방|가뭄\s*스트레스)$/;

export function isVagueCauseName(name: string): boolean {
  return VAGUE_NAME.test(collapse(name));
}

/** 동의어·표기 통일 (구체 명칭으로) */
const CANON_RULES: Array<[RegExp, string]> = [
  [/^(저온|냉해|동해|한해|서리)\s*(장해|피해|현상|스트레스)?$/, "저온 장해"],
  [/^(고온|열해)\s*(장해|피해|현상|스트레스)?$/, "고온 장해"],
  [/^(일소|햇빛\s*데임|햇볕\s*데임)\s*(피해|장해|현상)?$/, "일소 피해"],
  [/^(수분\s*부족|가뭄|건조)\s*(피해|장해|스트레스|현상)?$/, "건조 피해"],
  [/^(과습|침수|수해)\s*(피해|장해|스트레스)?$/, "과습 피해"],
  [/^(뿌리\s*손상|뿌리\s*장해|뿌리\s*부패)$/, "뿌리 손상"],
  [/^(배꼽\s*썩음(증)?|잎\s*끝\s*마름)$/, "칼슘 결핍"],
  [/^(질소|N)\s*(결핍|부족)$/i, "질소 결핍"],
  [/^(칼슘|석회|Ca)\s*(결핍|부족)$/i, "칼슘 결핍"],
  [/^(칼륨|칼리|가리|K)\s*(결핍|부족)$/i, "칼륨 결핍"],
  [/^(철|철분|Fe)\s*(결핍|부족)$/i, "철 결핍"],
  [/^(엽록소|철분)\s*결핍$/, "철 결핍"],
];

export function canonicalCauseName(raw: string, crop?: string | null): string {
  let v = collapse(raw).replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  if (!v) return "";
  v = stripCropPrefix(v, crop);
  for (const [re, out] of CANON_RULES) {
    if (re.test(v)) return out;
  }
  return v.slice(0, 30);
}

/** 원인 이름으로 종류(kind)를 바로잡는다 — 결핍·환경 원인이 '병해'로 들어와도 PSIS 조회로 새지 않게 */
export function resolveKind(name: string, provided?: unknown): DiagKind {
  if (/결핍|과다\s*증/.test(name)) return "생리장해";
  if (/저온|고온|일소|건조|가뭄|과습|수분\s*(부족|과다)|냉해|동해|서리|우박|강풍|염류|바람\s*피해/.test(name)) {
    return "환경";
  }
  if (/열과|약해|농약\s*피해|추대|생리\s*장해/.test(name)) return "생리장해";
  if (DIAG_KINDS.includes(provided as DiagKind)) return provided as DiagKind;
  if (/진딧물|응애|총채|나방|벌레|노린재|가루이|깍지|달팽이|선충|파리|매미충|굴파리|잎벌레|벼룩/.test(name)) {
    return "해충";
  }
  return "병해";
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** 후보 2~3개의 확률 합을 100으로 맞춘다 (1순위는 90% 상한). 후보 1개면 그대로 둔다 */
export function normalizeProbabilities(causes: CleanCause[]): CleanCause[] {
  const n = causes.length;
  if (n === 0) return causes;
  if (n === 1) return [{ ...causes[0], confidence: clamp(Math.round(causes[0].confidence), 0, 100) }];
  const sum = causes.reduce((a, c) => a + c.confidence, 0);
  const raw =
    sum > 0
      ? causes.map((c) => (c.confidence / sum) * 100)
      : n === 2
        ? [50, 50]
        : [50, 30, 20];
  if (raw[0] > 90) {
    const restSum = raw.slice(1).reduce((a, v) => a + v, 0) || 1;
    raw[0] = 90;
    for (let i = 1; i < n; i++) raw[i] = (raw[i] / restSum) * 10;
  }
  const out = raw.map((v, i) => ({ ...causes[i], confidence: i === n - 1 ? 1 : clamp(Math.round(v), 1, 99) }));
  const used = out.slice(0, n - 1).reduce((a, c) => a + c.confidence, 0);
  out[n - 1].confidence = clamp(100 - used, 1, 99);
  return out;
}

/** 모델이 준 causes를 정리한다 — 범주형 이름 제거·이름 통일·중복 제거·확률 합 100 */
export function sanitizeCauses(raw: unknown, crop?: string | null): { causes: CleanCause[]; dropped: string[] } {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Map<string, CleanCause>();
  const dropped: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const c = item as RawCause;
    const rawName = collapse(c.name);
    if (!rawName) continue;
    const name = canonicalCauseName(rawName, crop);
    if (!name) continue;
    if (isVagueCauseName(name)) {
      dropped.push(rawName);
      continue;
    }
    const next: CleanCause = {
      name,
      kind: resolveKind(name, c.kind),
      confidence: clamp(Math.round(Number(c.confidence) || 0), 0, 100),
      why: collapse(c.why).slice(0, 200),
      how_to_tell: collapse(c.how_to_tell).slice(0, 160),
      field_check: collapse(c.field_check).slice(0, 160),
    };
    const prev = seen.get(name);
    if (!prev || next.confidence > prev.confidence) {
      seen.set(name, {
        ...next,
        why: next.why || prev?.why || "",
        how_to_tell: next.how_to_tell || prev?.how_to_tell || "",
        field_check: next.field_check || prev?.field_check || "",
      });
    }
  }
  let causes = Array.from(seen.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
  causes = normalizeProbabilities(causes);
  return { causes, dropped: Array.from(new Set(dropped)) };
}

/** 약·자재 추천 상태: retake > check_first > crop_mismatch > ok */
export function computePrescriptionState(args: {
  readable: boolean;
  cropMismatch: boolean;
  causes: CleanCause[];
}): PrescriptionState {
  if (!args.readable) return "retake";
  if (args.causes.length === 0) return "ok";
  const top = args.causes[0];
  const second = args.causes[1];
  const ambiguous = top.confidence < 40 || (!!second && top.confidence - second.confidence < 10);
  if (ambiguous) return "check_first";
  if (args.cropMismatch) return "crop_mismatch";
  return "ok";
}

// ───────── 10초 현장 확인 (§4-5) ─────────
const FC = {
  root: "뽑힌 뿌리의 흙을 털고 ① 썩는 냄새 ② 손으로 눌러 물러짐·탄력 ③ 가위로 자른 단면의 갈변을 확인하세요.",
  leafYellow:
    "어느 잎이 노랗게 변했는지 보세요 — 아랫잎 전체면 질소, 아랫잎 잎맥만 녹색이면 마그네슘, 새잎 잎맥만 녹색이면 철, 새잎 끝이 타면 칼슘, 가장자리 마름이면 칼륨·수분 부족입니다.",
  cold: "밤 최저기온과 서리를 확인하고, 잎이 물러지지 않고 말랐는지(냉해) / 물러졌는지(동해·과습)를 보세요.",
  sun: "햇빛 받는 쪽 면만 희거나 갈색으로 탈색됐는지, 그늘진 잎은 정상인지 보세요.",
  soil: "흙을 3cm 깊이로 만져보세요 — 보슬보슬 마르면 물 부족(관수), 질척이고 냄새가 나면 과습(배수)입니다.",
  calcium: "새잎 끝이 갈색으로 타거나 생장점이 기형인지, 고추·토마토 과실 배꼽에 검은 상처가 있는지 보세요.",
  underside:
    "잎 뒷면을 손전등으로 10초 비춰 작은 벌레·탈피각·끈적임·검은 배설물·흰 가루가 있는지 확인하세요.",
  lesion: "최근 2주 안에 친 약의 이름과 농도를 떠올려 보세요 — 새로 나온 잎이 정상이면 약해, 병이 계속 번지면 병해입니다.",
  field:
    "밭을 한 바퀴(10걸음) 돌며 같은 증상이 군데군데(점)인지 전체인지 보세요 — 전체면 물·온도·양분, 점·가장자리부터면 해충·병해 확산입니다.",
  leafSpot: "잎에서 병반 경계가 뚜렷한지(점무늬·동심원·곰팡이 가루)와 잎 뒷면에 흰 가루·솜털이 있는지 보세요.",
} as const;

export type FieldCheckCause = { name: string; kind?: string };

/** 밭에서 10초 안에 할 수 있는 확인 동작 3개 (원인이 비면 일반 확인 3개) */
export function suggestFieldChecks(causes: FieldCheckCause[], opts?: { crop?: string | null }): string[] {
  const picks: string[] = [];
  const add = (s: string) => {
    if (picks.length < 3 && !picks.includes(s)) picks.push(s);
  };
  const names = causes.map((c) => c.name).join(" ");
  const kinds = causes.map((c) => String(c.kind ?? ""));
  const pest = kinds.includes("병해") || kinds.includes("해충");

  if (/뿌리|과습|시듦|시들|위조|활착/.test(names)) add(FC.root);
  if (/저온|냉해|동해|서리/.test(names)) add(FC.cold);
  if (/일소|고온/.test(names)) add(FC.sun);
  if (/칼슘/.test(names)) add(FC.calcium);
  if (/결핍|황화|질소|칼륨|철|마그네슘/.test(names) || kinds.includes("생리장해")) add(FC.leafYellow);
  if (/건조|가뭄|수분/.test(names)) add(FC.soil);
  if (kinds.includes("병해")) add(FC.leafSpot);
  if (pest) add(FC.underside);
  if (kinds.includes("병해")) add(FC.lesion);
  if (kinds.includes("환경") || kinds.includes("생리장해")) add(FC.field);
  // 모자라면 일반 확인으로 채운다
  for (const s of [FC.field, FC.soil, FC.underside, FC.lesion, FC.leafSpot]) add(s);
  return picks.slice(0, 3);
}

/** 모델이 준 field_checks를 쓰고, 모자라면 위 표에서 채운다 (항상 3개) */
export function normalizeFieldChecks(
  raw: unknown,
  causes: FieldCheckCause[],
  opts?: { crop?: string | null }
): string[] {
  const fromModel = Array.isArray(raw)
    ? raw
        .map((x) => collapse(x))
        .filter((x) => x.length >= 8)
        .slice(0, 3)
    : [];
  if (fromModel.length >= 3) return fromModel;
  const fill = suggestFieldChecks(causes, opts).filter((x) => !fromModel.includes(x));
  return [...fromModel, ...fill].slice(0, 3);
}

/** 모델이 how_to_tell을 비워 보냈을 때 쓰는 구별법 한 문장 */
export function defaultHowToTell(name: string): string {
  if (/저온|냉해|동해/.test(name)) return "밤 최저기온이 낮았고 잎이 말랐으면 저온 장해, 잎이 물러지고 냄새가 나면 과습·동해입니다.";
  if (/건조|가뭄|수분/.test(name)) return "흙 3cm가 보슬보슬 마르면 건조, 질척이고 냄새가 나면 과습입니다.";
  if (/과습|뿌리/.test(name)) return "뽑힌 뿌리에서 썩는 냄새가 나고 누르면 물러지면 뿌리 손상·과습, 단단하면 다른 원인입니다.";
  if (/질소/.test(name)) return "아랫잎부터 전체가 균일하게 노랗게 변하면 질소, 새잎 잎맥 사이만 노르면 철·마그네슘입니다.";
  if (/칼슘/.test(name)) return "새잎 끝이 타거나 과실 배꼽이 검게 무르면 칼슘, 잎 가장자리부터 마르면 칼륨·건조입니다.";
  if (/칼륨/.test(name)) return "잎 가장자리부터 누렇게 타고 마르면 칼륨, 흙이 마르면 수분 부족입니다.";
  if (/철/.test(name)) return "새잎의 잎맥은 녹색이고 잎맥 사이만 노란지 확인하세요(오래된 잎부터면 마그네슘·질소).";
  if (/일소/.test(name)) return "햇빛 받는 쪽 면만 희거나 갈색이면 일소, 그늘진 잎도 이상하면 다른 원인입니다.";
  if (/약해/.test(name)) return "최근 2주 안에 친 약이 있고 새로 나온 잎은 정상이면 약해, 계속 번지면 병해입니다.";
  return "";
}
