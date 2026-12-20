// lib/googleSheets.ts
import { GoogleSpreadsheet, GoogleSpreadsheetWorksheet } from "google-spreadsheet";
import { JWT } from "google-auth-library";

export type SheetErrorCode =
  | "SHEET_ENV_MISSING"
  | "SHEET_TAB_NOT_FOUND"
  | "SHEET_HEADER_MISMATCH"
  | "SHEET_API_ERROR";

export class SheetError extends Error {
  code: SheetErrorCode;
  details: Record<string, unknown>;

  constructor(code: SheetErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "SheetError";
    this.code = code;
    this.details = details;
  }
}

type SheetEnv = {
  sheetId: string;
  clientEmail: string;
  privateKey: string;
  tabName: string;
  tabNameSource: "override" | "env" | "default(Sheet1)";
};

export type AppendToSheetOptions = {
  /** GOOGLE_SHEETS_TAB_NAME 대신 이 탭에 쓴다 (예: V2_DIAG_LOG) */
  tabName?: string;
  /** 로그에 남길 호출 위치 이름 */
  context?: string;
};

/** 헤더/키 정규화: 공백 + 보이지 않는 문자 제거 */
function norm(s: string) {
  return (s || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "") // zero-width 제거
    .trim();
}

function resolveSheetEnv(tabNameOverride?: string): SheetEnv {
  const sheetId = (process.env.GOOGLE_SHEETS_ID || "").trim();
  const clientEmail = (process.env.GOOGLE_SHEETS_CLIENT_EMAIL || "").trim();
  const privateKey = (process.env.GOOGLE_SHEETS_PRIVATE_KEY || "").trim();
  const envTab = (process.env.GOOGLE_SHEETS_TAB_NAME || "").trim();
  const override = (tabNameOverride || "").trim();

  const missing: string[] = [];
  if (!sheetId) missing.push("GOOGLE_SHEETS_ID");
  if (!clientEmail) missing.push("GOOGLE_SHEETS_CLIENT_EMAIL");
  if (!privateKey) missing.push("GOOGLE_SHEETS_PRIVATE_KEY");

  const tabName = override || envTab || "Sheet1";
  const tabNameSource: SheetEnv["tabNameSource"] = override ? "override" : envTab ? "env" : "default(Sheet1)";

  if (missing.length > 0) {
    // 값은 절대 로그에 남기지 않고, 빠진 환경변수 이름만 알린다.
    throw new SheetError("SHEET_ENV_MISSING", `Missing env: ${missing.join(", ")}`, {
      missing,
      tabName,
      tabNameSource,
      googlesheetsTabNameSet: !!envTab,
    });
  }

  return { sheetId, clientEmail, privateKey, tabName, tabNameSource };
}

function apiErrorInfo(e: unknown): { message: string; apiStatus?: unknown; apiCode?: unknown } {
  const anyErr = e as {
    message?: string;
    code?: unknown;
    status?: unknown;
    response?: { status?: unknown; data?: { error?: { message?: string; code?: unknown; status?: unknown } } };
  };
  const apiErr = anyErr?.response?.data?.error;
  const message = apiErr?.message || anyErr?.message || String(e);
  const apiStatus = anyErr?.response?.status ?? anyErr?.status;
  const apiCode = apiErr?.code ?? apiErr?.status ?? anyErr?.code;
  return { message, apiStatus, apiCode };
}

function keyHint(message: string): string | undefined {
  if (/DECODER|private key|PEM|no start line|invalid_grant|invalid_client|JWT/i.test(message)) {
    return "Check GOOGLE_SHEETS_PRIVATE_KEY (PEM \\n escapes) and GOOGLE_SHEETS_CLIENT_EMAIL; confirm the service account still has access to the sheet.";
  }
  return undefined;
}

async function openSheet(tabNameOverride?: string): Promise<{ sheet: GoogleSpreadsheetWorksheet; tabName: string }> {
  const env = resolveSheetEnv(tabNameOverride);

  try {
    const auth = new JWT({
      email: env.clientEmail,
      key: env.privateKey.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    const doc = new GoogleSpreadsheet(env.sheetId, auth);
    await doc.loadInfo();

    const availableTabs = doc.sheetsByIndex.map((s) => s.title);
    const sheet = doc.sheetsByTitle[env.tabName];
    if (!sheet) {
      const tabEnvMissing = !tabNameOverride && !(process.env.GOOGLE_SHEETS_TAB_NAME || "").trim();
      const hint = tabEnvMissing
        ? `GOOGLE_SHEETS_TAB_NAME is not set (defaulted to "${env.tabName}")`
        : `Sheet tab not found: "${env.tabName}"`;
      throw new SheetError(
        "SHEET_TAB_NOT_FOUND",
        `${hint}. Available tabs: ${availableTabs.length ? availableTabs.join(", ") : "(none)"}`,
        {
          tabName: env.tabName,
          tabNameSource: env.tabNameSource,
          googlesheetsTabNameSet: !!(process.env.GOOGLE_SHEETS_TAB_NAME || "").trim(),
          availableTabs,
        }
      );
    }

    return { sheet, tabName: env.tabName };
  } catch (e) {
    if (e instanceof SheetError) throw e;
    const info = apiErrorInfo(e);
    const hint = keyHint(info.message);
    throw new SheetError("SHEET_API_ERROR", `Google Sheets API error (load spreadsheet): ${info.message}`, {
      tabName: env.tabName,
      tabNameSource: env.tabNameSource,
      stage: "loadInfo",
      ...info,
      ...(hint ? { hint } : {}),
    });
  }
}

export async function appendToSheet(
  row: Record<string, any>,
  options: AppendToSheetOptions = {}
): Promise<boolean> {
  const context = options.context || "google_sheets";
  const { sheet, tabName } = await openSheet(options.tabName);

  try {
    await sheet.loadHeaderRow();

    const rawHeaders: string[] = sheet.headerValues || [];
    const headers = rawHeaders.map(norm).filter(Boolean);

    const rawRowKeys = Object.keys(row);
    const rowKeys = rawRowKeys.map(norm);

    const normalizedRow: Record<string, any> = {};
    for (let i = 0; i < rawRowKeys.length; i++) {
      normalizedRow[norm(rawRowKeys[i])] = row[rawRowKeys[i]];
    }

    const missingInSheet = rowKeys.filter((k) => !headers.includes(k));
    if (missingInSheet.length > 0) {
      throw new SheetError(
        "SHEET_HEADER_MISMATCH",
        `Header mismatch in tab "${tabName}". These keys are not in sheet headers: ${missingInSheet.join(", ")}`,
        {
          tabName,
          missingInSheet,
          rowKeyCount: rowKeys.length,
          sheetHeaderCount: headers.length,
          sheetHeaders: headers,
          stage: "header",
        }
      );
    }

    const missingInRow = headers.filter((h) => !(h in normalizedRow));
    if (missingInRow.length > 0) {
      console.log(
        JSON.stringify({
          tag: "google_sheets_blank_headers",
          context,
          tabName,
          missingInRow,
        })
      );
    }

    const added = await sheet.addRow(normalizedRow);
    console.log(
      JSON.stringify({
        tag: "google_sheets_append_ok",
        context,
        tabName,
        rowNumber: added?.rowNumber ?? null,
        cells: rowKeys.length,
      })
    );

    return true;
  } catch (e) {
    if (e instanceof SheetError) throw e;
    const info = apiErrorInfo(e);
    throw new SheetError("SHEET_API_ERROR", `Google Sheets API error (append/header): ${info.message}`, {
      tabName,
      context,
      stage: "append_or_header",
      ...info,
    });
  }
}

/** 실패 내용을 구조화된 JSON 한 줄로 남긴다 (비밀값·URL·토큰은 넣지 않는다) */
export function describeSheetError(e: unknown): Record<string, unknown> {
  if (e instanceof SheetError) {
    return { code: e.code, message: e.message, ...e.details };
  }
  const anyErr = e as { message?: string; code?: unknown; status?: unknown };
  return {
    code: "SHEET_UNKNOWN_ERROR",
    message: anyErr?.message || String(e),
    ...(anyErr?.code !== undefined ? { rawCode: anyErr.code } : {}),
    ...(anyErr?.status !== undefined ? { rawStatus: anyErr.status } : {}),
  };
}

export function logSheetFailure(context: string, e: unknown, meta: Record<string, unknown> = {}): void {
  console.error(
    JSON.stringify({
      tag: "google_sheets_error",
      context,
      at: new Date().toISOString(),
      ...meta,
      error: describeSheetError(e),
    })
  );
}
