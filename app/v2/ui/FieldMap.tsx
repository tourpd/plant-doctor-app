"use client";

// 항공사진 지도 — 손가락으로 끌어 옮기고, 눌러서 내 밭을 고른다 (지도 라이브러리 없이 타일만 깐다)
import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { hasDirect, vwBaseTile, vwCadastral, vwTile } from "../lib/vworldClient";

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
  onPick?: (lat: number, lon: number) => void; // 없으면 누르기는 안 되고, 끌기·확대만
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const h = props.height ?? 260;
  // 밭 경계가 있으면 밭 전체가 화면에 들어오는 배율로 시작한다
  const [z, setZ] = useState(() => {
    const ring = props.ring;
    if (!ring || ring.length < 3) return props.zoom ?? 17;
    for (let zz = 19; zz >= 12; zz--) {
      const xs = ring.map((p) => lon2x(p[0], zz)), ys = ring.map((p) => lat2y(p[1], zz));
      if (Math.max(...xs) - Math.min(...xs) <= 320 * 0.6 && Math.max(...ys) - Math.min(...ys) <= h * 0.6) return zz;
    }
    return 12;
  });
  // 두 손가락 벌리기·오므리기
  // 사진(항공사진) ↔ 지도(길·마을 이름). 지적도 선은 둘 다 위에 겹친다
  const [base, setBase] = useState<"photo" | "map">("photo");
  const lines = hasDirect() && z >= 16;
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const [c, setC] = useState({ lat: props.lat, lon: props.lon });
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);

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

  const gap = () => {
    const a = [...pts.current.values()];
    return a.length >= 2 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size >= 2) {
      pinch.current = gap();
      if (drag.current) drag.current.moved = true; // 두 손가락이면 누르기로 치지 않는다
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, cx, cy, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size >= 2 && pinch.current > 0) {
      const g = gap();
      if (g > pinch.current * 1.35) {
        setZ((v) => Math.min(19, v + 1));
        pinch.current = g;
      } else if (g < pinch.current / 1.35) {
        setZ((v) => Math.max(8, v - 1));
        pinch.current = g;
      }
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 8) d.moved = true;
    if (d.moved) setC({ lon: x2lon(d.cx - dx, z), lat: y2lat(d.cy - dy, z) });
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = 0;
    if (pts.current.size > 0) return;
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || !props.onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    props.onPick(y2lat(top + (e.clientY - r.top), z), x2lon(left + (e.clientX - r.left), z));
  };
  const cancel = (e: PointerEvent<HTMLDivElement>) => {
    pts.current.delete(e.pointerId);
    pinch.current = 0;
    drag.current = null;
  };
  const zoomBtn = { width: 44, height: 44, borderRadius: 12, border: "none", background: "#fff", fontSize: 26, fontWeight: 900, boxShadow: "0 1px 4px rgba(0,0,0,.35)" } as const;

  return (
    <div
      ref={box}
      data-testid="field-map"
      style={{ position: "relative", width: "100%", height: h, overflow: "hidden", borderRadius: 14, background: "#cfd8cf", touchAction: "none", userSelect: "none" }}
    >
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} style={{ position: "absolute", inset: 0 }}>
        {tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${base}/${t.key}`}
            src={base === "map" ? vwBaseTile(z, t.x, t.y) : vwTile(z, t.x, t.y)}
            alt=""
            draggable={false}
            onError={(e) => {
              // 조각 하나가 안 오면 세 번까지 다시 받는다
              const im = e.currentTarget;
              const n = Number(im.dataset.retry ?? "0");
              if (n >= 3) return;
              im.dataset.retry = String(n + 1);
              const base = im.src.split("#")[0].split("?r=")[0];
              setTimeout(() => {
                im.src = base.includes("?") ? `${base}&r=${n + 1}` : `${base}?r=${n + 1}`;
              }, 600 * (n + 1));
            }}
            style={{ position: "absolute", left: t.px, top: t.py, width: T, height: T, maxWidth: "none", pointerEvents: "none" }}
          />
        ))}
        {lines &&
          tiles.map((t) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`c/${t.key}`}
              src={vwCadastral(z, t.x, t.y)}
              alt=""
              draggable={false}
              style={{ position: "absolute", left: t.px, top: t.py, width: T, height: T, maxWidth: "none", pointerEvents: "none", filter: base === "photo" ? "brightness(3) drop-shadow(0 0 1px #000)" : undefined }}
            />
          ))}
        {!ringPts && !props.onPick && (
          // 경계가 없는 밭은 저장한 자리에 동그라미
          <div aria-hidden="true" style={{ position: "absolute", left: lon2x(props.lon, z) - left - 13, top: lat2y(props.lat, z) - top - 13, width: 26, height: 26, borderRadius: 13, border: "4px solid #ffeb3b", boxShadow: "0 0 4px #000", pointerEvents: "none" }} />
        )}
        {ringPts && (
          <svg width={w} height={h} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <polygon points={ringPts} fill="rgba(255,235,59,.18)" stroke="#ffeb3b" strokeWidth={3} />
          </svg>
        )}
      </div>
      {(
        <div style={{ position: "absolute", right: 8, top: 8, display: "grid", gap: 6 }}>
          <button aria-label="크게" style={zoomBtn} onClick={() => setZ((v) => Math.min(19, v + 1))}>＋</button>
          <button aria-label="작게" style={zoomBtn} onClick={() => setZ((v) => Math.max(8, v - 1))}>－</button>
        </div>
      )}
      {hasDirect() && (
        <button
          data-testid="map-base"
          onClick={() => setBase((b) => (b === "photo" ? "map" : "photo"))}
          style={{ position: "absolute", left: 8, top: 8, minHeight: 44, padding: "0 14px", borderRadius: 12, border: "none", background: "#fff", fontSize: 16, fontWeight: 900, boxShadow: "0 1px 4px rgba(0,0,0,.35)" }}
        >
          {base === "photo" ? "🗺 지도로 보기" : "📷 사진으로 보기"}
        </button>
      )}
      {hasDirect() && z < 16 && (
        <div style={{ position: "absolute", left: 8, right: 8, bottom: 22, textAlign: "center", fontSize: 14, fontWeight: 800, color: "#fff", textShadow: "0 0 4px #000" }}>＋를 눌러 크게 하면 밭 경계선이 보여요</div>
      )}
      <div style={{ position: "absolute", left: 6, bottom: 4, fontSize: 11, color: "#fff", textShadow: "0 0 3px #000" }}>{base === "photo" ? "항공사진" : "지도"}·지적도: 국토교통부 브이월드</div>
    </div>
  );
}
