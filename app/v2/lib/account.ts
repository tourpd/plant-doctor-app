// app/v2/lib/account.ts  (브라우저)
// 농민 회원 — 이름·전화번호·숫자 4자리. 가입하면 밭 목록이 서버에 맡겨져 휴대폰을 바꿔도 그대로 나오고,
// 서버가 밭을 대신 지켜보다가 이상이 있으면 먼저 알려 준다.
import type { Field } from "./store";

const KEY = "pd2_account";
export type Account = { id: string; token: string; name: string; phone: string; marketing: boolean };

export function getAccount(): Account | null {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? "null") as Account | null;
    return a?.id && a.token ? a : null;
  } catch {
    return null;
  }
}
function setAccount(a: Account | null) {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    /* 무시 */
  }
}
const head = (a: Account) => ({ "Content-Type": "application/json", "x-farmer-id": a.id, "x-farmer-token": a.token });

type Res = { ok: true; account: Account; fields: Field[] } | { ok: false; error: string };

async function enter(body: Record<string, unknown>): Promise<Res> {
  try {
    const r = await fetch("/api/v2/farmer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!d?.ok) return { ok: false, error: d?.error ?? "처리하지 못했습니다." };
    const account: Account = { id: d.id, token: d.token, name: d.name, phone: d.phone, marketing: !!d.marketing };
    setAccount(account);
    return { ok: true, account, fields: Array.isArray(d.fields) ? (d.fields as Field[]) : [] };
  } catch {
    return { ok: false, error: "인터넷 연결을 확인해 주세요." };
  }
}
export const signUp = (o: { name: string; phone: string; pin: string; marketing: boolean; fields: Field[] }) => enter({ mode: "signup", consent: true, ...o });
export const logIn = (o: { phone: string; pin: string }) => enter({ mode: "login", ...o });

/** 이 휴대폰에서만 나가기 (서버에 맡긴 것은 그대로) */
export function logOut() {
  setAccount(null);
}

/** 탈퇴 — 서버에 맡긴 이름·전화번호·밭을 모두 지운다 */
export async function leave(): Promise<boolean> {
  const a = getAccount();
  if (!a) return true;
  const ok = await fetch("/api/v2/farmer", { method: "DELETE", headers: head(a) }).then((r) => r.ok).catch(() => false);
  if (ok) setAccount(null);
  return ok;
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** 밭 목록이 바뀌면 조금 뒤 서버에도 맡긴다 (가입한 사람만) */
export function syncFields(fields: Field[]) {
  const a = getAccount();
  if (!a) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void fetch("/api/v2/farmer", { method: "PUT", headers: head(a), body: JSON.stringify({ fields }) }).catch(() => undefined);
  }, 1500);
}

export async function savePush(subscription: PushSubscriptionJSON | null): Promise<boolean> {
  const a = getAccount();
  if (!a) return false;
  return fetch("/api/v2/farmer", { method: "PUT", headers: head(a), body: JSON.stringify({ subscription }) }).then((r) => r.ok).catch(() => false);
}

export async function me(): Promise<{ fields: Field[]; push: boolean } | null> {
  const a = getAccount();
  if (!a) return null;
  try {
    const r = await fetch("/api/v2/farmer", { headers: head(a) });
    if (r.status === 401) {
      setAccount(null);
      return null;
    }
    const d = await r.json();
    return d?.ok ? { fields: Array.isArray(d.fields) ? (d.fields as Field[]) : [], push: !!d.push } : null;
  } catch {
    return null;
  }
}
