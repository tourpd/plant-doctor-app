"use client";
// app/v2/ui/InstallButton.tsx
// "휴대폰 화면에 깔기" 단추. 안드로이드는 누르면 바로 깔리고, 아이폰은 방법을 그림 글로 보여 준다.
// 이미 깔아서 앱으로 열었으면 보이지 않는다.
import { useEffect, useState } from "react";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function InstallButton() {
  const [evt, setEvt] = useState<BIP | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    setIos(isIos);
    if (isIos) setShow(true);
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIP);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);

  if (!show) return null;
  return (
    <div style={{ background: "#fff", borderRadius: 16, padding: 14, margin: "10px 0", display: "flex", gap: 12, alignItems: "center", border: "1px solid #d7e6d2" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/farm-diary/farm-diary-192.png?v=2" alt="" width={56} height={56} style={{ borderRadius: 14 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 900, fontSize: 18 }}>휴대폰 화면에 깔기</div>
        {help ? (
          <div style={{ fontSize: 15, lineHeight: 1.5 }}>
            ① 아래 가운데 <b>공유 단추(□↑)</b>를 누르고 ② <b>&quot;홈 화면에 추가&quot;</b>를 누르세요. 깔면 알림도 옵니다.
          </div>
        ) : (
          <div style={{ fontSize: 15, color: "#555" }}>앱처럼 바로 열리고, 줄 날 알림이 옵니다</div>
        )}
      </div>
      <button
        data-testid="install"
        style={{ background: "#1f6b3a", color: "#fff", border: 0, borderRadius: 12, padding: "12px 16px", fontSize: 17, fontWeight: 900 }}
        onClick={async () => {
          if (evt) {
            await evt.prompt();
            const r = await evt.userChoice.catch(() => ({ outcome: "" }));
            if (r.outcome === "accepted") setShow(false);
          } else if (ios) setHelp(true);
        }}
      >
        깔기
      </button>
    </div>
  );
}
