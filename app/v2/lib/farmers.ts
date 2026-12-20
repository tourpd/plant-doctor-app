// app/v2/lib/farmers.ts  (서버에서만 쓴다)
// 농민 회원: 이름·전화번호·숫자 4자리로 가입하고, 밭 목록을 서버에 맡긴다.
// 휴대폰을 바꿔도 밭이 그대로 따라오고, 서버가 밭을 대신 지켜보다가 먼저 알려 줄 수 있다.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import type webpush from "web-push";

const COL = "pd2_farmers";
export const CONSENT_VERSION = "2026-12-08";

/** 서버에 맡기는 밭 한 곳 (휴대폰의 Field 에서 필요한 것만) */
export type ServerField = Record<string, unknown> & { name: string };
/** 밭마다 서버가 마지막으로 본 위성 결과 */
export type Watch = { date: string; ndvi: number; checkedAt: number; alertedDate?: string };

export type Farmer = {
  id: string;
  name: string;
  phone: string; // 숫자만
  pinSalt: string;
  pinHash: string;
  tokens: string[]; // 로그인한 휴대폰들 (열쇠의 해시)
  fields: ServerField[];
  watch?: Record<string, Watch>;
  subscription?: webpush.PushSubscription | null;
  consentAt: number;
  consentVersion: string;
  marketing: boolean; // 판매·행사 안내를 받겠다고 따로 동의했는지
  marketingAt?: number;
  fails?: number;
  lockedUntil?: number;
  createdAt: number;
  updatedAt: number;
};

export const farmersReady = (): boolean => !!(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY);

export async function db() {
  const admin = (await import("firebase-admin")).default;
  await import("../../../lib/firebaseAdmin");
  return admin.firestore();
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const pinHash = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString("hex");
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/[\r\n<>]/g, " ").trim().slice(0, 20) : "");
export const cleanPhone = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "").slice(0, 11) : "");
export const validPhone = (p: string) => /^01[016789]\d{7,8}$/.test(p);
export const validPin = (v: unknown): v is string => typeof v === "string" && /^\d{4}$/.test(v);

/** 밭 목록을 서버에 둘 만큼만 다듬는다 (크기·개수 제한) */
export function cleanFields(v: unknown): ServerField[] {
  if (!Array.isArray(v)) return [];
  const out: ServerField[] = [];
  for (const f of v.slice(0, 30)) {
    if (!f || typeof f !== "object") continue;
    const name = cleanName((f as { name?: unknown }).name);
    if (!name) continue;
    const json = JSON.stringify(f);
    if (json.length > 12000) continue;
    out.push({ ...(JSON.parse(json) as Record<string, unknown>), name });
  }
  return out;
}

function newToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString("hex");
  return { token, hash: sha(token) };
}

export type Session = { id: string; token: string; name: string; phone: string; fields: ServerField[]; marketing: boolean };

export async function signup(o: { name: string; phone: string; pin: string; fields: ServerField[]; marketing: boolean }): Promise<Session | { error: string }> {
  const d = await db();
  const dup = await d.collection(COL).where("phone", "==", o.phone).limit(1).get();
  if (!dup.empty) return { error: "이미 가입한 전화번호입니다. '전에 가입했어요'로 들어오세요." };
  const salt = randomBytes(16).toString("hex");
  const { token, hash } = newToken();
  const ref = d.collection(COL).doc();
  const now = Date.now();
  const doc: Farmer = {
    id: ref.id, name: o.name, phone: o.phone, pinSalt: salt, pinHash: pinHash(o.pin, salt), tokens: [hash], fields: o.fields,
    consentAt: now, consentVersion: CONSENT_VERSION, marketing: o.marketing, ...(o.marketing ? { marketingAt: now } : {}), createdAt: now, updatedAt: now,
  };
  await ref.set(doc);
  return { id: ref.id, token, name: o.name, phone: o.phone, fields: o.fields, marketing: o.marketing };
}

/** 전에 가입한 사람이 새 휴대폰에서 들어온다. 숫자 4자리를 5번 틀리면 10분 잠근다 */
export async function login(o: { phone: string; pin: string }): Promise<Session | { error: string }> {
  const d = await db();
  const snap = await d.collection(COL).where("phone", "==", o.phone).limit(1).get();
  if (snap.empty) return { error: "가입한 적이 없는 전화번호입니다." };
  const ref = snap.docs[0].ref;
  const f = snap.docs[0].data() as Farmer;
  const now = Date.now();
  if ((f.lockedUntil ?? 0) > now) return { error: "숫자를 여러 번 틀려 잠시 잠겼습니다. 10분 뒤에 다시 해 주세요." };
  if (!same(pinHash(o.pin, f.pinSalt), f.pinHash)) {
    const fails = (f.fails ?? 0) + 1;
    await ref.update(fails >= 5 ? { fails: 0, lockedUntil: now + 10 * 60e3 } : { fails });
    return { error: "숫자 4자리가 맞지 않습니다." };
  }
  const { token, hash } = newToken();
  await ref.update({ tokens: [...(f.tokens ?? []), hash].slice(-5), fails: 0, lockedUntil: 0, updatedAt: now });
  return { id: f.id, token, name: f.name, phone: f.phone, fields: f.fields ?? [], marketing: !!f.marketing };
}

/** 요청 머리의 열쇠로 본인인지 확인 */
export async function auth(req: Request): Promise<{ ref: FirebaseFirestore.DocumentReference; farmer: Farmer } | null> {
  const id = (req.headers.get("x-farmer-id") ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  const token = req.headers.get("x-farmer-token") ?? "";
  if (!id || token.length < 20) return null;
  const ref = (await db()).collection(COL).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const farmer = snap.data() as Farmer;
  const h = sha(token);
  return (farmer.tokens ?? []).some((t) => same(t, h)) ? { ref, farmer } : null;
}

export async function listFarmers(limit = 500): Promise<Farmer[]> {
  const snap = await (await db()).collection(COL).orderBy("createdAt", "desc").limit(limit).get();
  return snap.docs.map((x) => x.data() as Farmer);
}
