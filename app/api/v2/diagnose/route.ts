// app/api/v2/diagnose/route.ts
// 작물 사진 → 의심 원인(병·해충·생리장해·환경) → 내 작물에 "등록된 약"까지 한 번에 돌려준다.
// 약 이름·희석배수는 AI가 지어내지 않는다. 등록 자료(공식·제조사)에서만 가져온다.
//
// 2026-12-20 P0 (진단 프롬프트 v2.1):
//  - 원인 후보 2~3개(확률 합 100) 강제 · 범주형 이름 금지(서버에서도 제거) · 질소 결핍 과진단 가드
//  - 원인마다 how_to_tell / field_check(10초 동작) + 전체 field_checks 3개
//  - 병해·해충만 PSIS/공식 등록 약(findForTarget) · 환경·생리장해는 비농약 농자재(causeMaterials)
//  - prescription_state(ok/check_first/crop_mismatch/retake) — 저신뢰·근접이면 추천을 접는다
//  - V2_DIAG_LOG 기록은 기존 36열 그대로 (새 필드는 로그 함수가 무시한다)
import { NextResponse, after } from "next/server";
import OpenAI from "openai";
import { normalizeImage } from "../../../../lib/serverImage";
import { aiFailure, errCode, isSpendLimit, safeJsonParse } from "../../../v2/lib/aiUtil";
import { diversifyByMoa } from "../../../v2/lib/official";
import { findForTarget, officialSource, withTox } from "../../../v2/lib/officialFetch";
import { appendV2DiagnosisLog } from "../../../../lib/v2DiagnosisLog";
import {
  RETRY_RETAKE_MESSAGE,
  computePrescriptionState,
  defaultHowToTell,
  normalizeFieldChecks,
  sanitizeCauses,
  type CleanCause,
  type PrescriptionState,
  type RawCause,
} from "../../../v2/lib/diagnosisRules";
import {
  collectMaterialRx,
  type CauseMaterialProduct,
} from "../../../v2/lib/causeMaterials";
import { searchDiseases, searchPests } from "../../../../lib/ncpms/client";

export const runtime = "nodejs";
export const maxDuration = 60;

// 진단은 정확도가 중요해 큰 모델을 먼저 쓴다. Vercel 환경변수 DIAG_MODEL로 바꿀 수 있다.
const MODELS = Array.from(new Set([process.env.DIAG_MODEL || "gpt-4o", "gpt-4.1", "gpt-4o-mini"]));
const MAX_IMAGES = 3;
const MAX_BYTES = 4 * 1024 * 1024;
// 시험 호출(스모크 테스트)은 시트 기록에서 뺀다 — 기존 /api/vision 과 같은 규칙
const TEST_DEVICE_ID = "claude-system-check";
const PROMPT_VERSION = "v2.1-2026-12-20";

const SYSTEM_PROMPT = `
너는 대한민국 농촌진흥청 병해충 진단 전문가다. 농민이 찍은 작물 사진을 보고 원인을 판단한다. (진단 지침 v2.1)

[절대 규칙]
1. 사진에 보이는 증상만 근거로 판단한다. 안 보이는 것은 지어내지 않는다. 확실하지 않으면 확률을 낮게 쓰고, 꼭 확인할 것(check)에 무엇을 보면 갈리는지 쓴다.
2. 원인 후보(causes)는 반드시 2~3개 — 가장 가능성 높은 것 1개(1순위) + 열어 둘 다른 가능성 1~2개를 가능성 높은 순서로 쓴다.
   - 사진 한 장으로 단정하지 않는다. 뽑힌 뿌리 사진, 잎 한 장 사진처럼 애매하면 1순위 하나에 80%를 몰아넣지 말고 두 후보에 현실적인 확률을 나눠 준다.
   - confidence는 정수 0~100이고, 후보들의 합은 100에 가깝게(98~100) 맞춘다. 1순위는 90을 넘기지 않는다.
   - 사진 근거가 뚜렷하면 70~90을 쓸 수 있다. 생각 없이 50/60을 고정으로 쓰지 않는다.
   - 병해충이 하나도 안 보이는 건강한 사진이면 causes를 빈 배열([])로 두고 now에 "지금은 약을 치지 않아도 됩니다" 같은 안내를 쓴다. 없는 병을 억지로 만들지 않는다.
3. 원인 이름(name)은 표준 병해충명·구체 명칭으로만 짧게 쓴다. 작물 이름을 붙이지 않는다.
   - 병해·해충: "탄저병", "역병", "흰가루병", "노균병", "잿빛곰팡이병", "목화진딧물", "꽃노랑총채벌레", "담배가루이", "점박이응애", "담배나방" 처럼 구체적으로.
   - 환경·생리장해: "저온 장해", "고온 장해", "일소 피해", "건조 피해", "과습 피해", "칼슘 결핍", "질소 결핍", "칼륨 결핍", "철 결핍", "열과", "약해" 처럼 무엇이 문제인지 구체적으로.
   - 다음 뭉뚱그린 범주형 이름은 절대 쓰지 않는다(서버에서 지운다): "잎마름병", "수분 부족", "영양 결핍", "영양 부족", "영양 불균형", "뿌리썩음병", "생리장해", "생리적 문제", "환경 스트레스", "원인 불명", "원인 미상", "병해", "해충", "곰팡이병", "세균병", "바이러스병", "벌레 피해", "옥수수 나방", "기타".
   - [이 작물의 등록 병해충 목록]이 주어지면 병해·해충 이름은 그 목록에 있는 이름만 쓴다.
4. 질소 결핍을 쉽게 단정하지 않는다. 질소 결핍은 ① 아랫잎(오래된 잎)부터 전체가 균일하게 황화되고 ② 흙이 마르지 않았으며 ③ 뿌리에 썩는 냄새·물러짐이 없고 ④ 저온으로 인한 잎의 자주색(안토시아닌)이 아니라는 확인이 있을 때만 1순위로 쓴다.
   - 새잎 잎맥 사이 황화 = 철·마그네슘 결핍 쪽 / 잎 가장자리 마름 = 칼륨·수분 부족 쪽 / 뿌리 냄새·무름 = 과습·뿌리 손상 쪽을 먼저 의심한다.
5. 원인마다 농민이 밭에서 10초면 직접 가릴 수 있는 방법을 쓴다.
   - how_to_tell: 이 원인인지 다른 원인인지 밭에서 가릴 수 있는 한 문장. (예: "뽑힌 뿌리에서 썩는 냄새가 나고 손으로 눌러 물러지면 과습·뿌리 손상, 단단하고 냄새 없으면 저온 장해 쪽")
   - field_check: 지금 바로 할 수 있는 10초 동작 하나. (예: "뿌리 흙을 털고 냄새를 맡아 보세요", "잎 뒷면을 손전등으로 비춰 보세요", "흙을 3cm 깊이로 만져 보세요", "줄기를 가위로 잘라 단면이 갈색인지 보세요")
   - "멀칭 강화", "배수 점검" 같은 교과서 문장만으로 끝내지 않는다.
6. now/dont/check의 각 항목은 사진에서 본 증상·숫자·동작을 반드시 포함한다. ("…이 보이므로 …하세요" 형식) 어느 작물·어느 사진에나 맞는 교과서 문장 단독은 금지한다. (예: "잎 가장자리가 바짝 마른 것이 보이므로 흙 3cm를 만져 마르면 아침에 깊게 관수하세요")
7. field_checks: 밭에서 지금 10초 안에 농민이 직접 확인할 수 있는 동작 3개를 구체적으로 쓴다. (예: "뽑힌 뿌리의 흙을 털고 눌러서 물러지거나 썩는 냄새가 나는지 확인", "잎 뒷면을 손전등으로 비춰 작은 벌레·검은 배설물·흰 가루 확인", "밭을 10걸음 돌며 같은 증상이 군데군데인지 전체인지 확인")
8. 약 이름(상품명)·희석배수는 절대 쓰지 않는다. 약은 서버가 등록 자료에서 따로 찾는다.
9. kind는 "병해" | "해충" | "생리장해" | "환경" 중 하나만 쓴다. 비료·물·온도 등 환경·영양 문제는 kind를 "생리장해" 또는 "환경"으로 쓴다.
10. 농민이 읽기 쉬운 짧은 우리말로 쓴다. 반드시 JSON만 출력한다.

[출력 JSON 형식]
{
  "readable": boolean,              // 작물(잎·줄기·열매·뿌리)이 보여 진단할 수 있으면 true
  "retake": string | null,          // 진단하기 어려우면 어떻게 다시 찍을지 (예: "잎 뒷면을 가까이 찍어 주세요")
  "crop_seen": string | null,       // 사진 속 작물 이름(표준 작물명 한 단어, 예: "고추", "쪽파", "양파", "벼", "장미"). 어떤 작물이든 사진만 보고 판단한다
  "crop_mismatch": boolean,         // 농민 밭 작물과 사진 속 작물이 분명히 다르면 true (진단은 사진 속 작물 기준으로 한다)
  "causes": [                       // 가능성 높은 순서로 반드시 2~3개 (건강한 사진이면 빈 배열)
    {
      "name": string,               // 구체 병해충명 · "○○ 결핍" · "저온 장해" 등
      "kind": "병해" | "해충" | "생리장해" | "환경",
      "confidence": number,         // 0~100 정수, 후보 합 100, 1순위 ≤ 90
      "why": string,                // 사진에서 본 근거 한두 문장
      "how_to_tell": string,        // 밭에서 이 원인인지 가릴 수 있는 한 문장
      "field_check": string         // 지금 바로 할 10초 동작 하나
    }
  ],
  "now": string[],                  // 지금 바로 할 일 (약 이름 없이, 사진 증상·동작 포함) 최대 4개
  "dont": string[],                 // 하지 말 것 최대 3개
  "check": string[],                // 원인을 가르려면 확인할 것 최대 3개
  "field_checks": string[]          // 10초 현장 확인 동작 3개
}
`;

type ParsedDiag = {
  readable?: boolean;
  retake?: string | null;
  crop_seen?: string | null;
  crop_mismatch?: boolean;
  causes?: RawCause[];
  now?: unknown;
  dont?: unknown;
  check?: unknown;
  field_checks?: unknown;
};

type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
type ChatResult = { ok: true; content: string; model: string } | { ok: false; error: unknown };

/** OpenAI 호출 — 큰 모델부터 차례로 시도한다 (기존 동작 유지) */
async function completeChat(openai: OpenAI, messages: ChatMessage[]): Promise<ChatResult> {
  let lastErr: unknown = null;
  for (const model of MODELS) {
    try {
      const completion = await openai.chat.completions.create({
        model,
        temperature: 0.1,
        max_tokens: 1800,
        response_format: { type: "json_object" },
        messages,
      });
      return {
        ok: true,
        content: completion.choices[0]?.message?.content ?? "",
        model: (completion as { model?: string }).model || model,
      };
    } catch (e) {
      lastErr = e;
      const status = (e as { status?: number })?.status;
      if (errCode(e) === "insufficient_quota" || isSpendLimit(e)) break;
      if (status === 429) await new Promise((r) => setTimeout(r, 2000));
      else if (status !== 404 && status !== 403 && status !== 400) break;
    }
  }
  return { ok: false, error: lastErr };
}

function parseDiag(content: string): ParsedDiag | null {
  try {
    const v = safeJsonParse(content);
    return v && typeof v === "object" ? (v as ParsedDiag) : null;
  } catch {
    return null;
  }
}

const cleanList = (v: unknown, max: number): string[] =>
  (Array.isArray(v) ? v : [])
    .map((x) => (typeof x === "string" ? x.replace(/[\r\n\t]+/g, " ").trim() : ""))
    .filter(Boolean)
    .slice(0, max);

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then((v) => {
      clearTimeout(t);
      resolve(v);
    }).catch(() => {
      clearTimeout(t);
      resolve(fallback);
    });
  });
}

/** 이 작물의 NCPMS 등록 병해·해충 이름 (열쇠 없거나 실패하면 빈 배열 — 진단은 계속) */
async function registeredTargets(crop: string): Promise<string[]> {
  if (!crop.trim() || !process.env.NCPMS_API_KEY) return [];
  try {
    const [dis, pest] = await Promise.all([
      withTimeout(searchDiseases(crop, undefined, 20), 2500, []),
      withTimeout(searchPests(crop, undefined, 20), 2500, []),
    ]);
    const names = [...dis, ...pest].map((x) => String(x?.name ?? "").trim()).filter(Boolean);
    return Array.from(new Set(names)).slice(0, 40);
  } catch {
    return [];
  }
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    const formData = await req.formData();
    const images = formData
      .getAll("images")
      .filter((v): v is File => v instanceof File)
      .slice(0, MAX_IMAGES);
    const clean = (v: FormDataEntryValue | null) =>
      typeof v === "string" ? v.replace(/[\r\n]/g, " ").trim().slice(0, 30) : "";
    const crop = clean(formData.get("crop"));
    const farmType = clean(formData.get("farmType"));
    const region = clean(formData.get("region"));
    const month = new Date().getMonth() + 1;
    // v2 화면은 device_id를 보내지 않는다(빈칸=익명). 시험 호출만 device_id/헤더로 표시한다.
    const deviceIdRaw =
      formData.get("device_id") ?? req.headers.get("x-device-id") ?? "";
    const deviceId = clean(deviceIdRaw);
    const isSmokeTest =
      deviceId === TEST_DEVICE_ID ||
      deviceId.startsWith(`${TEST_DEVICE_ID}-`) ||
      (formData.get("test_mode") ?? "") === "1" ||
      req.headers.get("x-test-mode") === "1" ||
      new URL(req.url).searchParams.get("smoke") === "1";

    if (images.length === 0) {
      return NextResponse.json({ ok: false, code: "no-image", error: "작물 사진이 없습니다." }, { status: 400 });
    }
    if (images.some((f) => f.size > MAX_BYTES)) {
      return NextResponse.json(
        { ok: false, code: "too-big", error: "사진 용량이 너무 큽니다. '사진 찍기'로 다시 찍어 주세요." },
        { status: 413 }
      );
    }
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { ok: false, code: "no-key", error: "이 주소에는 AI 열쇠가 등록돼 있지 않아 진단할 수 없습니다." },
        { status: 500 }
      );
    }

    // 이 작물의 등록 병해충 목록은 사진 변환과 함께 미리 불러 둔다 (실패·지연은 무시)
    const regTargetsPromise = registeredTargets(crop);

    const parts = await Promise.all(
      images.map(async (f) => {
        const n = await normalizeImage(Buffer.from(await f.arrayBuffer()), f.type, f.name);
        return {
          type: "image_url" as const,
          image_url: { url: `data:${n.mime};base64,${n.buffer.toString("base64")}`, detail: "high" as const },
        };
      })
    );
    const regTargets = await regTargetsPromise;
    const farmer = [
      crop && `등록한 밭 작물(참고만, 사진 속 작물이 다르면 사진 기준): ${crop}`,
      farmType && `재배 방식: ${farmType}`,
      region && `지역: ${region}`,
      `지금: ${month}월`,
    ]
      .filter(Boolean)
      .join(", ");
    const regLine = regTargets.length
      ? `\n[이 작물의 등록 병해충 목록] ${regTargets.join(", ")} — 병해·해충 원인 이름은 이 목록에 있는 이름만 쓰십시오.`
      : "";
    const userText = `[농민 정보] ${farmer}${regLine}\n이 사진을 진단해 JSON으로만 답하십시오.`;
    const userMessage: ChatMessage = {
      role: "user",
      content: [{ type: "text", text: userText }, ...parts],
    };

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const first = await completeChat(openai, [{ role: "system", content: SYSTEM_PROMPT }, userMessage]);
    if (!first.ok) {
      console.error("❌ DIAG OPENAI ERROR:", first.error);
      return NextResponse.json({ ok: false, ...aiFailure(first.error, "진단할 수") }, { status: 502 });
    }
    const usedModel = first.model;
    const parsed = parseDiag(first.content);
    if (!parsed) {
      return NextResponse.json(
        { ok: false, code: "ai-parse", error: "진단 결과를 읽지 못했습니다. 다시 찍어 주세요." },
        { status: 502 }
      );
    }

    // 1차 정리: 범주형 이름 제거 · 이름 통일 · 확률 합 100
    let finalParsed: ParsedDiag = parsed;
    let sanitized = sanitizeCauses(parsed.causes, crop);

    // 후보가 2개 미만(범주형 이름이 지워졌거나 1개만 단정)이면 한 번만 다시 묻는다 (§6 보정/재질의)
    const hadProblem = parsed.readable !== false && Array.isArray(parsed.causes) && parsed.causes.length > 0;
    if (hadProblem && sanitized.causes.length < 2) {
      const dropped = sanitized.dropped.length ? sanitized.dropped.join(", ") : "후보 부족";
      const repairText = `[보정 요청] 지난 답변의 원인 후보가 규칙을 지키지 않았습니다(${dropped}; 2개 미만). 같은 사진을 다시 보고, 구체 명칭의 원인 후보 2~3개(각 confidence 정수, 합 100, 1순위 90 이하), 각 후보의 how_to_tell·field_check, field_checks 3개를 넣어 [출력 JSON 형식] 그대로 JSON만 다시 출력하십시오.`;
      const second = await completeChat(openai, [
        { role: "system", content: SYSTEM_PROMPT },
        userMessage,
        { role: "assistant", content: first.content },
        { role: "user", content: [{ type: "text", text: repairText }, ...parts] },
      ]);
      if (second.ok) {
        const p2 = parseDiag(second.content);
        if (p2) {
          const s2 = sanitizeCauses(p2.causes, crop);
          if (s2.causes.length > sanitized.causes.length) {
            finalParsed = p2;
            sanitized = s2;
          }
        }
      }
    }

    let readable = finalParsed.readable !== false;
    let retake =
      typeof finalParsed.retake === "string" && finalParsed.retake.trim()
        ? finalParsed.retake.trim().slice(0, 200)
        : null;

    // 사진에는 문제가 있다고 봤는데 구체 원인을 하나도 못 꺼낸 경우 → 솔직하게 다시 찍기 안내
    const finalHadProblem = Array.isArray(finalParsed.causes) && finalParsed.causes.length > 0;
    if (readable && finalHadProblem && sanitized.causes.length === 0) {
      readable = false;
      retake = retake || RETRY_RETAKE_MESSAGE;
    }

    const causes: CleanCause[] = sanitized.causes.map((c) => ({
      ...c,
      how_to_tell: c.how_to_tell || defaultHowToTell(c.name),
    }));

    // 어떤 작물이든 진단한다: 사진 속 작물이 밭 작물과 다르면 사진 속 작물 기준으로 약을 찾는다
    const seen = String(finalParsed.crop_seen ?? "").replace(/[^가-힣a-zA-Z]/g, "").slice(0, 12);
    const cropMismatch = !!finalParsed.crop_mismatch;
    const rxCrop = cropMismatch && seen ? seen : crop || seen;

    const prescription_state: PrescriptionState = computePrescriptionState({ readable, cropMismatch, causes });
    const fieldChecks = readable ? normalizeFieldChecks(finalParsed.field_checks, causes, { crop: rxCrop }) : [];

    // 저신뢰·1·2순위 근접(check_first)·판독불가(retake)면 약·자재 추천을 접는다 (§4-4 가드레일 3)
    const canRecommend = readable && prescription_state !== "check_first";

    const withRx = await Promise.all(
      causes.map(async (c) => {
        const pest = c.kind === "병해" || c.kind === "해충";
        if (!canRecommend || !pest || !rxCrop || c.confidence < 15) {
          return {
            ...c,
            rx: null,
            material_rx: [] as CauseMaterialProduct[],
            material_notice: null as string | null,
          };
        }
        const r = await findForTarget(rxCrop, c.name);
        return {
          ...c,
          rx: {
            ok: r.ok,
            code: r.ok ? null : r.code,
            target: r.ok ? r.target : null,
            total: r.products.length,
            moa_groups: new Set(r.products.map((p) => (p.moa_code ?? "").replace(/\s+/g, "") || "-")).size,
            products: await withTox(diversifyByMoa(r.products, 10)),
          },
          material_rx: [] as CauseMaterialProduct[],
          material_notice: null as string | null,
        };
      })
    );

    // 환경·생리장해·영양결핍 → 비농약 농자재(영양·생육 보조) 추천. 병해·해충은 이 경로로 오지 않는다.
    let materialRx: CauseMaterialProduct[] = [];
    let materialNotices: Array<{ for_cause: string; notice: string }> = [];
    if (canRecommend) {
      const agg = collectMaterialRx(
        withRx.map((c) => ({ name: c.name, kind: c.kind, confidence: c.confidence })),
        { crop: rxCrop, farmType, month }
      );
      materialRx = agg.products;
      materialNotices = agg.notices;
      for (const c of withRx) {
        if (c.kind === "병해" || c.kind === "해충") continue;
        const plan = agg.plans.find((p) => p.cause === c.name);
        if (plan) {
          c.material_rx = plan.products;
          c.material_notice = plan.notice;
        }
      }
    }

    const diagnosis = {
      readable,
      retake,
      crop_seen: finalParsed.crop_seen ?? null,
      crop_mismatch: cropMismatch,
      rx_crop: rxCrop || null,
      causes: withRx,
      now: cleanList(finalParsed.now, 4),
      dont: cleanList(finalParsed.dont, 3),
      check: cleanList(finalParsed.check, 3),
      field_checks: fieldChecks,
      prescription_state,
      materialRx,
      material_rx: materialRx,
      material_notices: materialNotices,
      prompt_version: PROMPT_VERSION,
    };

    // 실제 진단만 서버 시트(V2_DIAG_LOG)에 남긴다. after()로 응답 후 실행해 지연을 더하지 않는다.
    // (로그 함수는 기존 36열만 읽는다 — 새 필드는 무시되어 열이 밀리지 않는다)
    if (!isSmokeTest) {
      const durationMs = Date.now() - startedAt;
      const loggedAt = new Date();
      after(async () => {
        try {
          await appendV2DiagnosisLog({
            diagnosis,
            cropInput: crop,
            farmType,
            region,
            month,
            model: usedModel,
            durationMs,
            imageCount: images.length,
            deviceId: deviceId || null,
            now: loggedAt,
          });
        } catch (e) {
          console.error(
            JSON.stringify({
              tag: "v2_diag_log_unhandled",
              at: new Date().toISOString(),
              message: e instanceof Error ? e.message : String(e),
            })
          );
        }
      });
    }

    return NextResponse.json({
      ok: true,
      source: officialSource(),
      diagnosis,
    });
  } catch (e: unknown) {
    console.error("❌ DIAG API ERROR:", e);
    return NextResponse.json(
      { ok: false, code: "server", error: "진단 중 오류가 났습니다. 다시 찍어 주세요." },
      { status: 500 }
    );
  }
}
