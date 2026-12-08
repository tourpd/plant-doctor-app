"use client";

// 항공사진 지도 — 손가락으로 끌어 옮기고, 눌러서 내 밭을 고른다 (지도 라이브러리 없이 타일만 깐다)
import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { vwTile } from "../lib/vworldClient";

const T = 256;
const lon2x = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z * T;
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z * T;
};
const x2lon = (x: number, z: number) => (x / (2 ** z * T)) * 360 - 180;
const y2lat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (2 ** z * T)))) * 180) / Math.PI;

export function FieldMap(props: {
  lat: number;
  lon: number;
  zoom?: number;
  height?: number;
  ring?: number[][]; // [경도, 위도]
  onPick?: (lat: number, lon: number) => void; // 없으면 보기만
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [z, setZ] = useState(props.zoom ?? 17);
  const [c, setC] = useState({ lat: props.lat, lon: props.lon });
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const h = props.height ?? 260;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 320));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cx = lon2x(c.lon, z), cy = lat2y(c.lat, z);
  const left = cx - w / 2, top = cy - h / 2;
  const tiles: { key: string; x: number; y: number; px: number; py: number }[] = [];
  for (let ty = Math.floor(top / T); ty <= Math.floor((top + h) / T); ty++) {
    for (let tx = Math.floor(left / T); tx <= Math.floor((left + w) / T); tx++) {
      tiles.push({ key: `${z}/${tx}/${ty}`, x: tx, y: ty, px: tx * T - left, py: ty * T - top });
    }
  }
  const ringPts = props.ring?.map(([lo, la]) => `${lon2x(lo, z) - left},${lat2y(la, z) - top}`).join(" ");

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx, cy, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !props.onPick) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 8) d.moved = true;
    if (d.moved) setC({ lon: x2lon(d.cx - dx, z), lat: y2lat(d.cy - dy, z) });
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || !props.onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    props.onPick(y2lat(top + (e.clientY - r.top), z), x2lon(left + (e.clientX - r.left), z));
  };
  const zoomBtn = { width: 44, height: 44, borderRadius: 12, border: "none", background: "#fff", fontSize: 26, fontWeight: 900, boxShadow: "0 1px 4px rgba(0,0,0,.35)" } as const;

  return (
    <div
      ref={box}
      data-testid="field-map"
      style={{ position: "relative", width: "100%", height: h, overflow: "hidden", borderRadius: 14, background: "#cfd8cf", touchAction: "none", userSelect: "none" }}
    >
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ position: "absolute", inset: 0 }}>
        {tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={t.key}
            src={vwTile(z, t.x, t.y)}
            alt=""
            draggable={false}
            style={{ position: "absolute", left: t.px, top: t.py, width: T, height: T, pointerEvents: "none" }}
          />
        ))}
        {ringPts && (
          <svg width={w} height={h} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <polygon points={ringPts} fill="rgba(255,235,59,.18)" stroke="#ffeb3b" strokeWidth={3} />
          </svg>
        )}
      </div>
      {props.onPick && (
        <div style={{ position: "absolute", right: 8, top: 8, display: "grid", gap: 6 }}>
          <button aria-label="크게" style={zoomBtn} onClick={() => setZ((v) => Math.min(19, v + 1))}>＋</button>
          <button aria-label="작게" style={zoomBtn} onClick={() => setZ((v) => Math.max(8, v - 1))}>－</button>
        </div>
      )}
      <div style={{ position: "absolute", left: 6, bottom: 4, fontSize: 11, color: "#fff", textShadow: "0 0 3px #000" }}>항공사진: 국토교통부 브이월드</div>
    </div>
  );
}
