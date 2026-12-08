"use client";

// 내 밭 맡기기 — 이름·전화번호·숫자 4자리로 가입. 한 번 가입하면 다시 묻지 않는다.
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { Field } from "../lib/store";
import { getAccount, leave, logIn, logOut, me, savePush, signUp, type Account } from "../lib/account";
import { pushAddress } from "../lib/push";
import { C } from "./graphics";

const input: CSSProperties = { width: "100%", minHeight: 54, borderRadius: 14, border: "2px solid #cbd5e1", padding: "8px 12px", fontSize: 20, boxSizing: "border-box" };
const big: CSSProperties = { width: "100%", minHeight: 60, borderRadius: 18, border: "none", background: C.leaf, color: "#fff", fontSize: 20, fontWeight: 900 };
const link: CSSProperties = { border: "none", background: "transparent", color: C.sub, fontWeight: 800, fontSize: 15, padding: 0, textDecoration: "underline" };
const label: CSSProperties = { fontWeight: 800, marginTop: 10, marginBottom: 4, display: "block" };

export function AccountCard(props: { fields: Field[]; onFields: (fields: Field[]) => void; loginOnly?: boolean }) {
  const [acc, setAcc] = useState<Account | null>(null);
  const [mode, setMode] = useState<"closed" | "signup" | "login" | "menu">("closed");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [agree, setAgree] = useState(false);
  const [mkt, setMkt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [pushOn, setPushOn] = useState<boolean | null>(null);

  useEffect(() => {
    const a = getAccount();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAcc(a);
    if (a) void me().then((r) => (r ? setPushOn(r.push) : setAcc(getAccount())));
  }, []);

  async function turnOnPush(): Promise<string> {
    const sub = await pushAddress();
    if (typeof sub === "string") {
      return sub === "denied"
        ? "알림이 꺼져 있습니다. 휴대폰 설정에서 이 앱의 알림을 켜 주세요."
        : sub === "iphone-home"
          ? "아이폰은 공유 단추 → '홈 화면에 추가'로 앱을 깐 뒤에 알림을 켤 수 있어요."
          : "이 휴대폰에서는 알림을 켤 수 없습니다. 앱을 열면 결과는 그대로 볼 수 있어요.";
    }
    const ok = await savePush(sub);
    setPushOn(ok);
    return ok ? "알림을 켰습니다. 밭에 이상이 보이면 먼저 알려 드릴게요." : "알림 주소를 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.";
  }

  async function submit() {
    setMsg("");
    if (mode === "signup" && !agree) {
      setMsg("개인정보 수집·이용에 동의해 주세요.");
      return;
    }
    setBusy(true);
    const r = mode === "signup" ? await signUp({ name, phone, pin, marketing: mkt, fields: props.fields }) : await logIn({ phone, pin });
    if (!r.ok) {
      setBusy(false);
      setMsg(r.error);
      return;
    }
    setAcc(r.account);
    // 서버에 맡겨 둔 밭이 있으면 가져온다. 이 휴대폰에만 있는 밭은 그대로 둔다
    if (mode === "login" && r.fields.length) {
      const names = new Set(r.fields.map((f) => f.name));
      props.onFields([...r.fields, ...props.fields.filter((f) => !names.has(f.name))]);
    }
    setPin("");
    setMode("menu");
    setMsg(await turnOnPush());
    setBusy(false);
  }

  const card: CSSProperties = { background: "#fff", borderRadius: 20, padding: 16, marginTop: 12, boxShadow: "0 1px 0 #d9e2d8", borderLeft: `8px solid ${C.leaf}` };

  if (acc && mode !== "menu") {
    return (
      <div style={{ ...card, display: "flex", alignItems: "center", gap: 10 }} data-testid="acc-card">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 900, fontSize: 18 }}>{acc.name}님</div>
          <div style={{ fontSize: 15, color: C.sub, fontWeight: 700 }}>
            밭 {props.fields.length}곳을 맡아 두었어요{pushOn ? " · 알림 켜짐" : pushOn === false ? " · 알림 꺼짐" : ""}
          </div>
        </div>
        <button style={link} onClick={() => { setMsg(""); setMode("menu"); }}>내 정보</button>
      </div>
    );
  }

  if (acc && mode === "menu") {
    return (
      <div style={card} data-testid="acc-card">
        <div style={{ fontWeight: 900, fontSize: 20 }}>{acc.name}님</div>
        <div style={{ color: C.sub, fontWeight: 700 }}>{acc.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3")} · 밭 {props.fields.length}곳</div>
        <div style={{ marginTop: 6, fontSize: 15, color: C.sub }}>휴대폰을 바꿔도 전화번호와 숫자 4자리로 들어오면 밭이 그대로 나옵니다.</div>
        {!pushOn && (
          <button style={{ ...big, marginTop: 10, background: C.water }} disabled={busy} onClick={async () => { setBusy(true); setMsg(await turnOnPush()); setBusy(false); }}>
            🔔 밭에 이상 있으면 알림 받기
          </button>
        )}
        {msg && <div style={{ marginTop: 8, fontWeight: 800, color: C.leaf }}>{msg}</div>}
        <div style={{ display: "flex", gap: 16, marginTop: 12, flexWrap: "wrap" }}>
          <button style={link} onClick={() => { setMsg(""); setMode("closed"); }}>닫기</button>
          <button style={link} onClick={() => { logOut(); setAcc(null); setMode("closed"); }}>이 휴대폰에서 나가기</button>
          <button
            style={{ ...link, color: C.alert }}
            onClick={async () => {
              if (!window.confirm("탈퇴하면 서버에 맡긴 이름·전화번호·밭 정보가 모두 지워집니다. 탈퇴할까요?")) return;
              if (await leave()) { setAcc(null); setMode("closed"); } else setMsg("탈퇴를 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.");
            }}
          >
            탈퇴
          </button>
          <a href="/v2/privacy" style={{ ...link, display: "inline-block" }}>개인정보 처리방침</a>
        </div>
      </div>
    );
  }

  if (mode === "closed" && props.loginOnly) {
    // 밭을 아직 안 적은 첫 화면: 전에 가입한 분만 들어오게
    return (
      <div style={{ textAlign: "center", marginTop: 12 }} data-testid="acc-card">
        <button style={{ ...link, fontSize: 17, color: C.leaf }} data-testid="acc-login" onClick={() => setMode("login")}>전에 가입했어요 (내 밭 불러오기)</button>
      </div>
    );
  }
  if (mode === "closed") {
    return (
      <div style={card} data-testid="acc-card">
        <div style={{ fontWeight: 900, fontSize: 20 }}>내 밭, 우리가 지켜봐 드릴게요</div>
        <div style={{ color: C.sub, fontWeight: 600, marginTop: 2 }}>이름과 전화번호를 한 번만 적으면, 위성으로 밭을 지켜보다가 이상이 있으면 먼저 알려 드립니다. 휴대폰을 바꿔도 밭이 그대로 나와요.</div>
        <button style={{ ...big, marginTop: 10 }} data-testid="acc-open" onClick={() => setMode("signup")}>이름·전화번호 적기</button>
        <div style={{ marginTop: 8 }}>
          <button style={link} onClick={() => setMode("login")}>전에 가입했어요</button>
        </div>
      </div>
    );
  }

  const signup = mode === "signup";
  return (
    <div style={card} data-testid="acc-card">
      <div style={{ fontWeight: 900, fontSize: 20 }}>{signup ? "내 밭 맡기기" : "전에 가입한 번호로 들어오기"}</div>
      {signup && (
        <>
          <label style={label} htmlFor="acc-name">이름</label>
          <input id="acc-name" data-testid="acc-name" style={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="예: 홍길동" />
        </>
      )}
      <label style={label} htmlFor="acc-phone">휴대폰 번호</label>
      <input id="acc-phone" data-testid="acc-phone" style={input} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" />
      <label style={label} htmlFor="acc-pin">{signup ? "내가 정하는 숫자 4자리 (휴대폰 바꿀 때 필요)" : "가입할 때 정한 숫자 4자리"}</label>
      <input id="acc-pin" data-testid="acc-pin" style={{ ...input, letterSpacing: 8 }} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" type="password" autoComplete="off" placeholder="····" />
      {signup && (
        <>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 14, fontWeight: 800 }}>
            <input type="checkbox" data-testid="acc-agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 26, height: 26, flexShrink: 0 }} />
            <span>
              [필수] 개인정보 수집·이용에 동의합니다.
              <span style={{ display: "block", fontWeight: 500, fontSize: 14, color: C.sub, marginTop: 2 }}>
                모으는 것: 이름, 휴대폰 번호, 밭 위치(지번)·작물·면적, 알림 주소 · 쓰는 곳: 밭 정보 보관, 위성으로 밭 상태 확인과 알림, 영농 상담 연락 · 보관: 탈퇴할 때까지. 동의하지 않아도 가입 없이 앱을 쓸 수 있습니다.{" "}
                <a href="/v2/privacy" style={{ color: C.water }}>자세히 보기</a>
              </span>
            </span>
          </label>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 10, fontWeight: 800 }}>
            <input type="checkbox" data-testid="acc-mkt" checked={mkt} onChange={(e) => setMkt(e.target.checked)} style={{ width: 26, height: 26, flexShrink: 0 }} />
            <span>
              [선택] 한국농수산TV의 농자재·행사 안내를 문자·전화로 받겠습니다.
              <span style={{ display: "block", fontWeight: 500, fontSize: 14, color: C.sub, marginTop: 2 }}>동의하지 않아도 가입할 수 있고, 언제든 끊을 수 있습니다.</span>
            </span>
          </label>
        </>
      )}
      <button style={{ ...big, marginTop: 14, opacity: busy ? 0.6 : 1 }} data-testid="acc-submit" disabled={busy} onClick={() => void submit()}>
        {busy ? "처리 중…" : signup ? "가입하고 내 밭 맡기기" : "들어가기"}
      </button>
      {msg && <div style={{ marginTop: 8, fontWeight: 800, color: C.alert }}>{msg}</div>}
      <div style={{ display: "flex", gap: 16, marginTop: 10 }}>
        <button style={link} onClick={() => { setMsg(""); setMode("closed"); }}>그만두기</button>
        <button style={link} onClick={() => { setMsg(""); setMode(signup ? "login" : "signup"); }}>{signup ? "전에 가입했어요" : "처음이에요"}</button>
      </div>
    </div>
  );
}
