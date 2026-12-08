"use client";

// 관리자(대표님) 전용: 가입한 농민 명단. /admin 과 같은 관리자 열쇠를 쓴다.
import { useEffect, useState } from "react";

type Row = {
  name: string;
  phone: string;
  joined: string;
  marketing: boolean;
  push: boolean;
  fields: { name: string; crop: string; mode: string; area: number | null; region: string; addr: string; jimok: string; watch: { date: string; ndvi: number; alertedDate?: string } | null }[];
};

export default function FarmersAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [need, setNeed] = useState(false);
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let k = "";
    try {
      k = localStorage.getItem("pd_admin_key") || "";
    } catch {
      /* 무시 */
    }
    fetch("/api/admin/farmers", { headers: { "x-admin-key": k }, cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) return setNeed(true);
        const d = await r.json();
        if (!d?.ok) return setErr(d?.error ?? "불러오지 못했습니다.");
        setNeed(false);
        setRows(d.rows as Row[]);
      })
      .catch(() => setErr("불러오지 못했습니다."));
  }, [tick]);

  const tel = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
  const cell = { border: "1px solid #d9e2d8", padding: "6px 8px", verticalAlign: "top" } as const;

  if (need) {
    return (
      <main style={{ padding: 20, maxWidth: 420 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900 }}>관리자 전용</h1>
        <input value={key} onChange={(e) => setKey(e.target.value)} type="password" placeholder="관리자 열쇠" style={{ width: "100%", padding: 10, fontSize: 18, marginTop: 10 }} />
        <button
          onClick={() => {
            try {
              localStorage.setItem("pd_admin_key", key);
            } catch {
              /* 무시 */
            }
            setTick((t) => t + 1);
          }}
          style={{ marginTop: 10, padding: "10px 16px", fontSize: 18, fontWeight: 800 }}
        >
          열기
        </button>
      </main>
    );
  }

  const fieldCount = rows?.reduce((s, r) => s + r.fields.length, 0) ?? 0;
  return (
    <main style={{ padding: 16, fontSize: 15 }}>
      <h1 style={{ fontSize: 24, fontWeight: 900 }}>가입 농민 명단</h1>
      {err && <p style={{ color: "#cf3f2e", fontWeight: 800 }}>{err}</p>}
      {!rows && !err && <p>불러오는 중…</p>}
      {rows && (
        <>
          <p style={{ fontWeight: 800 }}>
            농민 {rows.length}명 · 밭 {fieldCount}곳 · 판매 안내 동의 {rows.filter((r) => r.marketing).length}명
          </p>
          <p style={{ color: "#5b6b60" }}>판매 안내에 동의하지 않은 분께는 광고 문자·전화를 하면 안 됩니다. 영농 상담 연락은 됩니다.</p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", minWidth: 760 }}>
              <thead>
                <tr style={{ background: "#e3f1e6" }}>
                  {["가입일", "이름", "전화", "판매 안내", "알림", "밭 (작물 · 면적 · 지번 · 최근 위성)"].map((h) => (
                    <th key={h} style={{ ...cell, textAlign: "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.phone}>
                    <td style={cell}>{r.joined}</td>
                    <td style={{ ...cell, fontWeight: 800 }}>{r.name}</td>
                    <td style={cell}><a href={`tel:${r.phone}`}>{tel(r.phone)}</a></td>
                    <td style={cell}>{r.marketing ? "동의" : "—"}</td>
                    <td style={cell}>{r.push ? "켜짐" : "—"}</td>
                    <td style={cell}>
                      {r.fields.length === 0 && "—"}
                      {r.fields.map((f) => (
                        <div key={f.name}>
                          <b>{f.name}</b> · {f.crop || "?"} · {f.mode === "베란다" ? "베란다" : f.area ? `${f.area}평` : "?"} · {f.addr || f.region || "위치 없음"}
                          {f.jimok ? ` (${f.jimok})` : ""}
                          {f.watch ? ` · ${f.watch.date.slice(5)} 활력 ${Math.round(f.watch.ndvi * 100)}점${f.watch.alertedDate ? " ⚠ 알림 보냄" : ""}` : ""}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
