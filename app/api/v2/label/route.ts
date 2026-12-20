// app/api/v2/label/route.ts
// 농약·영양제·비료 라벨 사진을 읽어 "라벨에 적힌 내용만" 쉽게 정리한다.
import { NextResponse } from "next/server";
import OpenAI from "openai";
import { normalizeImage } from "../../../../lib/serverImage";
import { pickVariant } from "../../../v2/lib/official";
import { findLearned, saveLearned } from "../../../v2/lib/learned";
import { findOfficial, officialSource, withTox } from "../../../v2/lib/officialFetch";
import { errCode, errDetail, isSpendLimit, safeJsonParse } from "../../../v2/lib/aiUtil";
import { cleanProductKey, isPesticideCategory } from "../../../v2/lib/productKey";

export const runtime = "nodejs";
export const maxDuration = 60;

// 라벨 읽기는 가벼운 모델로 충분하다. Vercel 환경변수 LABEL_MODEL로 바꿀 수 있다.
// 앞의 모델이 이 계정에서 안 되면 다음 모델로 넘어간다 (마지막은 운영 진단이 쓰는 모델).
const MODELS = Array.from(
  new Set([process.env.LABEL_MODEL || "gpt-4.1-mini", "gpt-4o-mini", "gpt-4o"])
);
const MAX_IMAGES = 2;
const MAX_BYTES = 4 * 1024 * 1024;

const SYSTEM_PROMPT = `
너는 대한민국 농약·비료·영양제 포장 라벨을 읽어 주는 도우미다.

[절대 규칙]
- 사진의 라벨에 실제로 적힌 내용만 옮긴다. 라벨에 없는 내용은 절대 지어내지 않는다.
- 글씨가 안 보이거나 라벨에 없는 항목은 null로 둔다. 추측 금지.
- 희석배수, 사용 시기, 사용 횟수, 수확 전 사용 일수는 숫자를 라벨 그대로 옮긴다.
- 농민이 읽기 쉬운 짧은 우리말로 쓴다.
- 반드시 JSON만 출력한다.

[출력 JSON 형식]
{
  "readable": boolean,            // 제품 라벨로 읽을 수 있으면 true
  "need_more": string | null,     // 더 찍어야 할 면이 있으면 안내 문구 (예: "뒷면 사용법 표를 찍어 주세요")
  "product_name": string | null,
  "maker": string | null,
  "category": "살충제" | "살균제" | "제초제" | "영양제" | "비료" | "기타",
  "ingredient": string | null,    // 주성분과 함량. 제형(수화제, 액상수화제, 유제, 입제 등)이 보이면 함께 적는다
  "moa_code": string | null,      // 작용기작 표시기호. 라벨에 적힌 그대로 (예: "1a", "다3"). 없으면 null
  "npk": { "n": number, "p": number, "k": number } | null, // 비료·영양제의 질소·인산·칼리 보증성분 %(라벨 그대로, 예: 21-17-17). 안 보이면 null
  "net_kg": number | null,        // 한 포대·한 병의 정량을 kg으로 (20kg이면 20, 500ml·500g이면 0.5). 안 보이면 null
  "summary": {
    "where": string | null,       // 어디에 쓰나 (작물·병해충)
    "how_much": string | null,    // 물에 얼마나 타나 / 얼마나 주나
    "when": string | null,        // 언제 치나
    "caution": string | null      // 꼭 지킬 주의사항
  },
  "uses": [                       // 라벨의 적용 표. 표가 안 보이면 빈 배열
    {
      "crop": string,
      "target": string | null,
      "dilution": string | null,        // 라벨 표기 그대로 (예: "1,000배")
      "dilution_x": number | null,      // 희석배수 숫자만 (1,000배면 1000). 없으면 null
      "per_10a_amount": number | null,  // "10a당 사용량"이 약제 양으로 적혀 있으면 그 숫자 (예: 3kg이면 3)
      "per_10a_unit": string | null,    // 그 단위 (kg, g, ml, L)
      "spray_l_per_10a": number | null, // "10a당 살포량(물량)"이 리터로 적혀 있으면 그 숫자
      "timing": string | null,
      "max_count": number | null, // 사용 횟수 한도
      "phi_days": number | null   // 수확 며칠 전까지 사용
    }
  ],
  "my_use_index": number | null   // 농민의 작물과 같은 작물이 uses에 있으면 그 줄 번호(0부터). 없으면 null
}

[농민 정보가 주어지면]
- summary는 농민의 작물에 해당하는 줄을 기준으로 쓴다.
- 사진에 적용 작물 목록이나 사용법 표가 실제로 보이는데 그 안에 농민의 작물이 없을 때만 summary.where에 "라벨에 (작물명)은 없습니다"라고 쓴다.
- 사진에 적용 작물이나 사용법 표가 아예 보이지 않으면(앞면만 찍힌 경우 등) 작물이 없다고 쓰지 않는다. summary.where는 null로 두고 need_more에 "뒷면 사용법 표를 찍어 주세요"라고 쓴다.
- 농민 정보에 맞춰 숫자를 바꾸거나 계산하지 않는다. 숫자는 라벨 그대로다.
`;

export async function POST(req: Request) {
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
    const farmer = crop
      ? `\n[농민 정보] 작물: ${crop}${farmType ? `, 재배 방식: ${farmType}` : ""}`
      : "";

    if (images.length === 0) {
      return NextResponse.json(
        { ok: false, code: "no-image", error: "사진이 서버에 도착하지 않았습니다. 다시 해 주세요." },
        { status: 400 }
      );
    }
    if (images.some((f) => f.size > MAX_BYTES)) {
      return NextResponse.json(
        { ok: false, code: "too-big", error: "사진 용량이 너무 큽니다. '사진 찍기'로 다시 찍어 주세요." },
        { status: 413 }
      );
    }

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { ok: false, code: "no-key", error: "이 주소에는 AI 열쇠가 등록돼 있지 않아 라벨을 읽을 수 없습니다." },
        { status: 500 }
      );
    }

    // 갤럭시 HEIC·세로 사진도 AI가 읽을 수 있는 JPEG로 맞춘다 (운영 진단과 같은 처리)
    const parts = await Promise.all(
      images.map(async (f) => {
        const n = await normalizeImage(Buffer.from(await f.arrayBuffer()), f.type, f.name);
        return {
          type: "image_url" as const,
          image_url: { url: `data:${n.mime};base64,${n.buffer.toString("base64")}`, detail: "high" as const },
        };
      })
    );

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    let completion: OpenAI.Chat.Completions.ChatCompletion | null = null;
    let lastErr: unknown = null;
    for (const model of MODELS) {
      try {
        completion = await openai.chat.completions.create({
          model,
          temperature: 0,
          max_tokens: 1800,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `이 라벨 사진을 읽고 JSON 형식으로만 답하십시오. 라벨에 없는 내용은 null입니다.${farmer}`,
                },
                ...parts,
              ],
            },
          ],
        });
        break;
      } catch (e) {
        lastErr = e;
        const status = (e as { status?: number })?.status;
        // 충전금·결제 한도 문제는 어느 모델로도 안 되니 바로 알린다
        if (errCode(e) === "insufficient_quota" || isSpendLimit(e)) break;
        // 잠깐 몰린 경우(429)는 2초 쉬고 다음 모델로, 모델을 못 쓰는 경우(404·403·400)도 다음 모델로
        if (status === 429) await new Promise((r) => setTimeout(r, 2000));
        else if (status !== 404 && status !== 403 && status !== 400) break;
      }
    }
    if (!completion) {
      const status = (lastErr as { status?: number })?.status;
      const budget = isSpendLimit(lastErr);
      const quota = !budget && errCode(lastErr) === "insufficient_quota";
      console.error("❌ LABEL OPENAI ERROR:", lastErr);
      return NextResponse.json(
        {
          ok: false,
          code: budget ? "ai-budget" : quota ? "ai-quota" : status === 429 ? "ai-busy" : `ai-${status ?? "fail"}`,
          detail: errDetail(lastErr),
          error: budget
            ? "AI(OpenAI) 계정에 정해 둔 월 사용 한도를 다 써서 라벨을 읽을 수 없습니다. 한도를 올리거나 다음 달까지 기다려야 합니다."
            : quota
            ? "AI 이용 요금(충전금)이 떨어졌거나 결제 한도에 걸려 라벨을 읽을 수 없습니다."
            : status === 401
              ? "AI 열쇠가 맞지 않습니다."
              : status === 429
                ? "지금 AI 요청이 몰려 있습니다. 1분쯤 뒤에 다시 해 주세요."
                : "AI가 라벨을 읽지 못했습니다. 다시 해 주세요.",
        },
        { status: 502 }
      );
    }

    const parsed = safeJsonParse(completion.choices[0].message.content ?? "") as {
      readable?: boolean;
      product_name?: string | null;
      maker?: string | null;
      category?: string | null;
      ingredient?: string | null;
      summary?: { where?: string | null; how_much?: string | null; when?: string | null; caution?: string | null } | null;
      uses?: Record<string, unknown>[] | null;
    };

    // 상표 이름을 읽었으면 공식 등록 자료에서 사용법을 찾아 붙인다 (앞면 한 장으로 끝내기 위해)
    const name = typeof parsed?.product_name === "string" ? parsed.product_name : "";
    if (name) {
      const found = await findOfficial(name, crop);
      if (found.ok && found.products.length > 0) {
        // 비교 전에 띄어쓰기·용량(500ml·1L·20kg…)·제조사명(도프·㈜·(주)…)을 뗀다
        const key = cleanProductKey(name, parsed.maker);
        const keyOf = (p: { product_name: string; maker?: string | null }) => cleanProductKey(p.product_name, p.maker);
        // 1) 정리된 이름이 정확히 같은 제품
        let matched = key.length >= 2 ? found.products.filter((p) => keyOf(p) === key) : [];
        // 2) 비농약(제조사 자료·영양제·비료·유기농업자재)은 이름 포함까지 허용하되, 후보가 뚜렷할 때만.
        //    농약(살충·살균·제초)은 이름이 정확히 같을 때만 붙인다 (PLS 안전)
        if (matched.length === 0 && key.length >= 2) {
          const nonPesticide = found.products.filter(
            (p) => !isPesticideCategory(p.category) && (!!p.source_label || /유기농업자재|비료|영양제/.test(p.category))
          );
          const loose = nonPesticide.filter((p) => {
            const pk = keyOf(p);
            return pk.length >= 2 && (pk.includes(key) || key.includes(pk));
          });
          if (loose.length > 0) {
            const names = Array.from(new Set(loose.map(keyOf)));
            if (names.length === 1) {
              // 같은 제품의 제형 차이만 남았으면 한 제품으로 본다
              matched = loose;
            } else {
              // 검색어가 후보 이름을 품고 있으면(예: "아미65를 주면" 같은 긴 이름) 가장 긴 후보 하나만
              const contained = names.filter((n) => key.includes(n)).sort((a, b) => b.length - a.length);
              if (contained.length > 0 && (contained.length === 1 || contained[0].length > contained[1].length)) {
                matched = loose.filter((p) => keyOf(p) === contained[0]);
              }
            }
          }
        }
        if (matched.length > 0) {
          const hint = [name, parsed.ingredient ?? "", parsed.maker ?? ""].join(" ");
          return NextResponse.json({
            ok: true,
            label: parsed,
            official: { source: found.source ?? officialSource(), products: await withTox(matched.slice(0, 12)), picked: pickVariant(matched, hint) },
          });
        }
      }
      // 나라 자료에 없는 제품(비료·영양제·농자재)
      const hasTable = Array.isArray(parsed.uses) && parsed.uses.length > 0;
      if (hasTable) {
        // 사용법 표까지 찍혔으면 기억해 둔다 — 다음 농민은 앞면·이름만으로 된다 (농약은 기억하지 않는다)
        const saved = await saveLearned(parsed);
        return NextResponse.json({ ok: true, label: parsed, learned: saved });
      }
      // 앞면만 찍혔으면, 누가 뒷면을 찍어 둔 적이 있는지 본다
      const learned = await findLearned(name, crop);
      if (learned.length > 0) {
        return NextResponse.json({
          ok: true,
          label: parsed,
          official: { source: "라벨에서 읽은 내용", products: learned, picked: 0 },
        });
      }
    }
    return NextResponse.json({ ok: true, label: parsed });
  } catch (e: unknown) {
    console.error("❌ LABEL API ERROR:", e);
    return NextResponse.json(
      { ok: false, code: "server", error: "라벨을 읽는 중 오류가 났습니다. 다시 찍어 주세요." },
      { status: 500 }
    );
  }
}
