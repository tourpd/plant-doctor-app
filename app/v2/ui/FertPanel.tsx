"use client";
// app/v2/ui/FertPanel.tsx
// 비료·영양제: 내 밭 크기에 맞춘 양 + 이 작물의 나라 표준 비료량(성분)과 비교.
// 표준량 자료는 "비영리-변경금지" 조건이라 이 칸에는 판매 링크·상품 추천을 넣지 않는다.
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { NPK_NAME, parseNpk, productForStd, scaleToField } from "../lib/fert";
import type { FertStd, NPK } from "../lib/fert";

type Use = { per_10a_amount: number | null; per_10a_unit: string | null; dilution_x?: number | null; dilution?: string | null };

const box: CSSProperties = { background: "#f4f9f0", border: "1px solid #cfe3c2", borderRadius: 12, padding: 14, margin: "10px 0", fontSize: 17, lineHeight: 1.6 };
const small: CSSProperties = { fontSize: 13, color: "#666", marginTop: 6 };

const toKg = (v: number, unit: string | null): number | null => {
  const u = (unit ?? "").toLowerCase();
  if (u === "kg") return v;
  if (u === "g") return v / 1000;
  return null; // 액체(ml·L)는 물에 타는 양이라 포대 계산을 하지 않는다
};
const npkText = (x: NPK) => (["n", "p", "k"] as const).map((k) => `${NPK_NAME[k]} ${x[k]}`).join(" · ");

export function FertPanel(props: {
  crop: string;
  pyeong: number | null | undefined;
  use: Use | null;
  npk: NPK | null | undefined;
  ingredient: string | null;
  netKg: number | null | undefined;
}) {
  const { crop, pyeong, use } = props;
  const npk = props.npk ?? parseNpk(props.ingredient);
  const bagKg = props.netKg && props.netKg > 0 ? props.netKg : null;
  const [std, setStd] = useState<FertStd | null>(null);
  const [stdSource, setStdSource] = useState("");
  const [stdState, setStdState] = useState<"loading" | "ok" | "none">("loading");

  useEffect(() => {
    if (!crop) {
      setStdState("none");
      return;
    }
    let alive = true;
    fetch(`/api/v2/fert?crop=${encodeURIComponent(crop)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d?.ok) {
          setStd(d.std as FertStd);
          setStdSource(String(d.source ?? ""));
          setStdState("ok");
        } else setStdState("none");
      })
      .catch(() => alive && setStdState("none"));
    return () => {
      alive = false;
    };
  }, [crop]);

  const area = pyeong && pyeong > 0 ? pyeong : null;
  const per10aKg = use?.per_10a_amount != null ? toKg(use.per_10a_amount, use.per_10a_unit) : null;
  const mine = area && per10aKg ? scaleToField(per10aKg, area, bagKg) : null;
  const pre = std && npk && area ? productForStd(std.pre, npk, area, bagKg) : null;

  return (
    <div data-testid="fert-panel">
      {/* 물에 타서 주는 제품은 위 약통 그림이 이미 계산한다. 흙에 넣는 비료만 이 칸을 보인다 */}
      {!(use?.dilution_x || use?.dilution) && (
      <div style={box}>
        <b>🌱 내 밭에 얼마나</b>
        {!area && <div>밭 크기(평)를 넣으면 내 밭에 줄 양을 계산해 드려요.</div>}
        {area && mine && (
          <div>
            라벨 기준 10a당 {use?.per_10a_amount}
            {use?.per_10a_unit} → <b>내 밭 {area}평에 {mine.kg}kg</b>
            {mine.bags !== null && <> (약 <b>{mine.bags}포</b>)</>}
          </div>
        )}
        {area && !mine && <div>라벨에 10a당 주는 양이 안 보여요. 뒷면 사용법을 찍으면 계산해 드려요.</div>}
        {npk && <div style={small}>이 제품 성분: {npkText(npk)} (%)</div>}
      </div>
      )}

      {stdState === "ok" && std && (
        <div style={box} data-testid="fert-std">
          <b>📋 {std.crop} 표준 비료량 (10a당 성분 kg)</b>
          <div>밑거름: {npkText(std.pre)}</div>
          <div>웃거름: {npkText(std.post)}</div>
          {pre && (
            <div style={{ marginTop: 6 }}>
              이 제품으로 밑거름 {NPK_NAME[pre.basis]}를 맞추면 <b>내 밭에 {pre.kg}kg</b>
              {pre.bags !== null && <> (약 {pre.bags}포)</>}. 그러면 {npkText(pre.supplied)} kg/10a가 들어갑니다.
            </div>
          )}
          <div style={small}>
            출처: {stdSource}. 흙 검사(시군 농업기술센터, 무료)를 받으면 내 밭에 맞는 처방이 따로 나옵니다.
          </div>
        </div>
      )}
    </div>
  );
}
