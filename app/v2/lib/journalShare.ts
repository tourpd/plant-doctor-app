// app/v2/lib/journalShare.ts (브라우저)
// 일지를 휴대폰(IndexedDB)에 먼저 저장하고, 같은 기록을 중앙(구글시트 영농일지 DB)에도 한 줄 보낸다.
// - 이름·전화번호는 절대 보내지 않는다. 밭 이름도 보내지 않고 시·군 단위까지만 보낸다.
// - 보내지 않기로 바꿀 수 있다(통계 보내기 끄기). 신호가 없으면 쌓아 두었다가 다음에 보낸다.
import type { Entry, Field } from "./store";
import { getAccount } from "./account";

const OUT_KEY = "pd2_outbox"; // 아직 못 보낸 줄
const SHARE_KEY = "pd2_share"; // "off"면 통계로 보내지 않는다
const WHO_KEY = "pd2_share_who"; // "on"이면 가입 농가로 묶어서 보낸다 (선택)
const MAX_OUT = 60;

/** 보낼 한 줄 (개인을 알아볼 수 있는 값은 넣지 않는다) */
export type ShareRow = {
  at: string; // 접수 시각 (한국 시각)
  date: string; // 기록 날짜
  region: string; // 시·군
  crop: string;
  mode: string; // 농사·텃밭·베란다
  farmType: string; // 노지·시설하우스·스마트팜
  area: number | null; // 평
  kind: string; // 살균제·살충제·비료·영양제·작업·진단
  product: string;
  ingredient: string;
  moa: string;
  target: string;
  dilution: string;
  dose: string;
  waterL: number | null;
  tanks: number | null;
  phiDays: number | null;
  maxCount: number | null;
  nextDate: string;
  memo: string;
  who: string; // "익명" 또는 "가입 xxxx" (가입 농가가 보내기를 켠 경우에만)
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 공간이 막혀도 일지 자체는 휴대폰에 남는다 */
  }
}

/** 통계로 보내는 중인가 (기본은 보냄, 농민이 끌 수 있다) */
export function shareOn(): boolean {
  try {
    return localStorage.getItem(SHARE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setShare(on: boolean): void {
  try {
    if (on) localStorage.removeItem(SHARE_KEY);
    else localStorage.setItem(SHARE_KEY, "off");
  } catch {
    /* 무시 */
  }
}

/** 가입 농가로 묶어서 보내는 데 동의했는가 (기본은 익명) */
export function idOn(): boolean {
  try {
    return localStorage.getItem(WHO_KEY) === "on";
  } catch {
    return false;
  }
}

export function setIdOn(on: boolean): void {
  try {
    if (on) localStorage.setItem(WHO_KEY, "on");
    else localStorage.removeItem(WHO_KEY);
  } catch {
    /* 무시 */
  }
}

function kstNow(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  // 기기 시계가 한국이 아니어도 한국 시각으로 적는다
  const kst = new Date(d.getTime() + (d.getTimezoneOffset() + 540) * 60000);
  return `${kst.getFullYear()}-${p(kst.getMonth() + 1)}-${p(kst.getDate())} ${p(kst.getHours())}:${p(kst.getMinutes())}`;
}

/** 가입 농가가 보낸 줄은 가입번호 앞자리로만 묶는다 (이름·전화번호는 보내지 않는다) */
function whoOf(): string {
  const a = getAccount();
  if (!a?.id || !idOn()) return "익명";
  let h = 0;
  for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) % 0xffffffff;
  return `가입 ${h.toString(16).padStart(8, "0").slice(0, 6)}`;
}

/** 일지 한 건을 보낼 줄로 바꾼다. 밭 이름은 넣지 않는다 */
export function rowOf(e: Entry, field: Field | null): ShareRow {
  const kind =
    e.kind === "spray"
      ? e.category ?? "약·영양제"
      : e.kind === "work"
        ? e.work ?? "작업"
        : e.kind === "diag"
          ? "사진 진단"
          : "작물 사진";
  return {
    at: kstNow(),
    date: e.date,
    region: field?.region ?? "",
    crop: e.crop ?? field?.crop ?? "",
    mode: field?.mode ?? "농사",
    farmType: field?.type ?? "",
    area: e.area ?? field?.area ?? null,
    kind,
    product: e.product ?? "",
    ingredient: e.ingredient ?? "",
    moa: e.moa ?? "",
    target: e.target ?? "",
    dilution: e.dilution ?? "",
    dose: e.dose ?? "",
    waterL: typeof e.waterL === "number" ? e.waterL : null,
    tanks: typeof e.tanks === "number" ? e.tanks : null,
    phiDays: typeof e.phiDays === "number" ? e.phiDays : null,
    maxCount: typeof e.maxCount === "number" ? e.maxCount : null,
    nextDate: e.nextDate ?? "",
    memo: (e.memo ?? "").slice(0, 80),
    who: whoOf(),
  };
}

/** 한 건을 대기줄에 넣고 바로 보내 본다 (실패해도 일지 저장에는 영향이 없다) */
export function shareEntry(e: Entry, field: Field | null): void {
  if (!shareOn()) return;
  const out = read<ShareRow[]>(OUT_KEY, []);
  out.push(rowOf(e, field));
  write(OUT_KEY, out.slice(-MAX_OUT));
  void flush();
}

/** 대기줄에 쌓인 기록을 보낸다. 신호가 없으면 그대로 두고 다음 기회에 다시 보낸다 */
let sending = false;
export async function flush(): Promise<boolean> {
  if (!shareOn()) {
    write(OUT_KEY, []);
    return true;
  }
  if (sending) return false; // 같은 줄을 두 번 보내지 않는다
  const out = read<ShareRow[]>(OUT_KEY, []);
  if (out.length === 0) return true;
  sending = true;
  try {
    const r = await fetch("/api/v2/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: out.slice(0, 40) }),
    });
    const d = (await r.json().catch(() => null)) as { ok?: boolean } | null;
    if (!r.ok || !d?.ok) return false;
    write(OUT_KEY, read<ShareRow[]>(OUT_KEY, []).slice(out.slice(0, 40).length));
    return true;
  } catch {
    return false;
  } finally {
    sending = false;
  }
}

/** 아직 못 보낸 줄 수 (화면에 "N건 보내는 중"으로 보여 준다) */
export function pendingCount(): number {
  return read<ShareRow[]>(OUT_KEY, []).length;
}
