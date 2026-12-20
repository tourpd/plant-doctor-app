// lib/v2DiagnosisLog.ts
// /api/v2/diagnose 진단 1건을 구글시트 V2_DIAG_LOG 탭에 구조화해 남긴다.
// - 실제 값만 기록하고, 없는 값은 빈칸으로 둔다(가짜 값 금지).
// - 호출부는 after()로 응답 뒤에 비동기 실행해 사용자 응답 지연을 만들지 않는다.
// - 실패는 Structured JSON console.error로 남긴다 (비밀값·URL·토큰 없음).
import { randomUUID } from "crypto";
import { appendToSheet, logSheetFailure } from "./googleSheets";

export const V2_DIAG_LOG_HEADERS = [
  "createdAt",
  "createdAtKST",
  "date",
  "source",
  "diagnosis_id",
  "model",
  "duration_ms",
  "image_count",
  "crop",
  "crop_input",
  "crop_seen",
  "crop_mismatch",
  "farmType",
  "region",
  "month",
  "readable",
  "retake",
  "cause1_name",
  "cause1_kind",
  "cause1_prob",
  "cause1_why",
  "cause1_rx_total",
  "cause2_name",
  "cause2_kind",
  "cause2_prob",
  "cause2_why",
  "cause2_rx_total",
  "cause3_name",
  "cause3_kind",
  "cause3_prob",
  "cause3_why",
  "cause3_rx_total",
  "now",
  "dont",
  "check",
  "device_id",
] as const;

export type V2LogCause = {
  name?: unknown;
  kind?: unknown;
  confidence?: unknown;
  why?: unknown;
  rx?: { total?: unknown } | null;
};

export type V2LogDiagnosis = {
  readable?: boolean;
  retake?: string | null;
  crop_seen?: string | null;
  crop_mismatch?: boolean;
  rx_crop?: string | null;
  causes?: V2LogCause[];
  now?: unknown[];
  dont?: unknown[];
  check?: unknown[];
};

export type V2DiagnosisLogInput = {
  diagnosis: V2LogDiagnosis;
  cropInput?: string | null;
  farmType?: string | null;
  region?: string | null;
  month?: number | string | null;
  model?: string | null;
  durationMs?: number | null;
  imageCount?: number | null;
  deviceId?: string | null;
  diagnosisId?: string;
  now?: Date;
};

export function getV2DiagTabName(): string {
  return (process.env.V2_DIAG_LOG_TAB_NAME || "").trim() || "V2_DIAG_LOG";
}

export function isV2DiagLogDisabled(): boolean {
  return (process.env.V2_DIAG_LOG_DISABLED || "").trim() === "1";
}

const cleanText = (v: unknown, max = 500): string =>
  typeof v === "string"
    ? v
        .replace(/[\r\n\t]/g, " ")
        .replace(/[<>]/g, "")
        .trim()
        .slice(0, max)
    : typeof v === "number" && Number.isFinite(v)
      ? String(v)
      : "";

const boolText = (v: unknown): string => (v === true ? "TRUE" : v === false ? "FALSE" : "");

const listText = (v: unknown): string =>
  Array.isArray(v)
    ? v
        .map((x) => cleanText(x, 400))
        .filter(Boolean)
        .join(" | ")
        .slice(0, 4000)
    : "";

function kstParts(d: Date): { kst: string; date: string } {
  const kstDate = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const kst = kstDate.toISOString().replace("T", " ").slice(0, 19);
  return { kst, date: kst.slice(0, 10) };
}

/** 시트 헤더 순서(V2_DIAG_LOG_HEADERS)와 정확히 같은 키로 한 줄을 만든다 */
export function buildV2DiagnosisLogRow(input: V2DiagnosisLogInput): Record<string, string> {
  const now = input.now instanceof Date ? input.now : new Date();
  const { kst, date } = kstParts(now);
  const d = input.diagnosis || {};
  const causes = Array.isArray(d.causes) ? d.causes.slice(0, 3) : [];

  const row: Record<string, string> = {
    createdAt: now.toISOString(),
    createdAtKST: kst,
    date,
    source: "v2",
    diagnosis_id: cleanText(input.diagnosisId, 60) || `v2_${randomUUID()}`,
    model: cleanText(input.model, 60),
    duration_ms:
      typeof input.durationMs === "number" && Number.isFinite(input.durationMs)
        ? String(Math.round(input.durationMs))
        : "",
    image_count:
      typeof input.imageCount === "number" && Number.isFinite(input.imageCount)
        ? String(input.imageCount)
        : "",
    crop: cleanText(d.rx_crop, 30) || cleanText(input.cropInput, 30) || cleanText(d.crop_seen, 30),
    crop_input: cleanText(input.cropInput, 30),
    crop_seen: cleanText(d.crop_seen, 30),
    crop_mismatch: boolText(d.crop_mismatch),
    farmType: cleanText(input.farmType, 30),
    region: cleanText(input.region, 40),
    month: cleanText(input.month, 10),
    readable: boolText(d.readable),
    retake: cleanText(d.retake, 300),
    now: listText(d.now),
    dont: listText(d.dont),
    check: listText(d.check),
    device_id: cleanText(input.deviceId, 40),
  };

  for (let i = 0; i < 3; i++) {
    const n = i + 1;
    const c = causes[i];
    row[`cause${n}_name`] = cleanText(c?.name, 40);
    row[`cause${n}_kind`] = cleanText(c?.kind, 20);
    row[`cause${n}_prob`] = cleanText(c?.confidence, 10);
    row[`cause${n}_why`] = cleanText(c?.why, 400);
    const total = c?.rx?.total;
    row[`cause${n}_rx_total`] =
      typeof total === "number" && Number.isFinite(total) ? String(total) : cleanText(total, 10);
  }

  // 헤더와 키 집합이 같은지 빌드 시점에 보장 (순서는 key 순서와 무관)
  for (const header of V2_DIAG_LOG_HEADERS) {
    if (!(header in row)) row[header] = "";
  }

  return row;
}

export async function appendV2DiagnosisLog(
  input: V2DiagnosisLogInput
): Promise<{ ok: boolean; row: Record<string, string> }> {
  const row = buildV2DiagnosisLogRow(input);
  const tabName = getV2DiagTabName();

  if (isV2DiagLogDisabled()) {
    console.warn(
      JSON.stringify({
        tag: "v2_diag_log_skipped",
        reason: "V2_DIAG_LOG_DISABLED=1",
        diagnosis_id: row.diagnosis_id,
      })
    );
    return { ok: true, row };
  }

  try {
    await appendToSheet(row, { tabName, context: "v2_diagnose" });
    return { ok: true, row };
  } catch (e) {
    logSheetFailure("v2_diagnose", e, {
      diagnosis_id: row.diagnosis_id,
      crop: row.crop,
      tabName,
    });
    return { ok: false, row };
  }
}
