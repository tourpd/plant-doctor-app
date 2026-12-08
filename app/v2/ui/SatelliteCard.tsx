"use client";

// 위성으로 본 내 밭 — 농사일지 첫 화면 카드
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Field } from "../lib/store";
import type { SatImage, SatPoint } from "../lib/satellite";
import { greenWord, ndviColor, satAdvice } from "../lib/satAdvice";
import { REGIONS } from "../lib/regions";
import { C, Icon } from "./graphics";

type SatData = { ok: boolean; series: SatPoint[]; image: SatImage | null; source: string; error?: string };

/** 밭 자리를 정확히 아는지: 직접 찍은 자리 > 등록할 때 휴대폰 위치 (시청 좌표는 밭 자리가 아니다) */
export function spotOf(f: Field | null | undefined): { lat: number; lon: number } | null {
  if (!f) return null;
  if (f.spot) return f.spot;
  if (f.lat === undefined || f.lon === undefined) return null;
  const isTownHall = REGIONS.some((r) => Math.abs(r.lat - f.lat!) < 1e-6 && Math.abs(r.lon - f.lon!) < 1e-6);
  return isTownHall ? null : { lat: f.lat, lon: f.lon };
}

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Pic(props: { img: SatImage; kind: "rgb" | "ndvi"; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { img, kind } = props;
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const data = ctx.createImageData(img.w, img.h);
    for (let i = 0; i < img.w * img.h; i++) {
      let rgb: [number, number, number];
      if (kind === "rgb") rgb = [img.rgb[i * 3], img.rgb[i * 3 + 1], img.rgb[i * 3 + 2]];
      else {
        const v = img.ndvi[i];
        rgb = v === null ? [200, 200, 200] : ndviColor(v);
      }
      data.data.set([...rgb, 255], i * 4);
    }
    ctx.putImageData(data, 0, 0);
  }, [img, kind]);
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  return (
    <figure style={{ margin: 0, flex: 1, minWidth: 0 }}>
      <div style={{ position: "relative", width: "100%", aspectRatio: `${img.w} / ${img.h}`, borderRadius: 12, overflow: "hidden", background: "#ddd" }}>
        <canvas ref={ref} width={img.w} height={img.h} style={{ width: "100%", height: "100%", display: "block" }} />
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: pct(img.cx - img.rPx, img.w),
            top: pct(img.cy - img.rPx, img.h),
            width: pct(img.rPx * 2, img.w),
            height: pct(img.rPx * 2, img.h),
            border: "3px solid #fff",
            borderRadius: "50%",
            boxShadow: "0 0 0 2px rgba(0,0,0,.45)",
            boxSizing: "border-box",
          }}
        />
      </div>
      <figcaption style={{ textAlign: "center", fontSize: 15, fontWeight: 800, marginTop: 4 }}>{props.label}</figcaption>
    </figure>
  );
}

function Trend({ series }: { series: SatPoint[] }) {
  const pts = series.filter((p): p is SatPoint & { ndvi: number } => p.ndvi !== null);
  if (pts.length < 2) return null;
  const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date);
  const W = 300, H = 90;
  const x = (d: string) => 10 + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - 20);
  const y = (v: number) => H - 12 - Math.max(0, Math.min(1, v)) * (H - 24);
  const line = pts.map((p) => `${x(p.date)},${y(p.ndvi)}`).join(" ");
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontWeight: 900, fontSize: 16 }}>작물 활력 변화</div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="날짜별 작물 활력 그래프">
        <line x1={10} x2={W - 10} y1={y(0.2)} y2={y(0.2)} stroke={C.line} strokeDasharray="4 4" />
        <line x1={10} x2={W - 10} y1={y(0.6)} y2={y(0.6)} stroke={C.line} strokeDasharray="4 4" />
        <polyline points={line} fill="none" stroke={C.leaf} strokeWidth={3} strokeLinejoin="round" />
        {pts.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(p.ndvi)} r={4} fill={C.leaf} />
        ))}
        <text x={10} y={H - 1} fontSize={12} fill={C.sub}>{md(pts[0].date)}</text>
        <text x={W - 10} y={H - 1} fontSize={12} fill={C.sub} textAnchor="end">{md(pts[pts.length - 1].date)}</text>
        <text x={W - 10} y={y(0.6) - 3} fontSize={11} fill={C.sub} textAnchor="end">무성</text>
        <text x={W - 10} y={y(0.2) - 3} fontSize={11} fill={C.sub} textAnchor="end">맨땅</text>
      </svg>
    </div>
  );
}

export function SatelliteCard(props: {
  field: Field;
  onSaveSpot: (spot: { lat: number; lon: number } | null) => void;
  photo: ReactNode; // 진단 사진 찍기 단추
}) {
  const { field } = props;
  const spot = spotOf(field);
  const [got, setGot] = useState<{ key: string; data: SatData } | null>(null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(true);

  const lat = spot?.lat, lon = spot?.lon, area = field.area;
  const query = (() => {
    if (lat === undefined || lon === undefined) return "";
    const q = new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5) });
    if (area) q.set("area", String(area));
    return q.toString();
  })();
  useEffect(() => {
    if (!query) return;
    let alive = true;
    fetch(`/api/v2/satellite?${query}`)
      .then((r) => r.json())
      .then((d: SatData) => alive && setGot({ key: query, data: d }))
      .catch(
        () => alive && setGot({ key: query, data: { ok: false, series: [], image: null, source: "", error: "위성 자료를 가져오지 못했습니다." } })
      );
    return () => {
      alive = false;
    };
  }, [query]);
  // 밭 자리가 바뀌면 예전 결과는 버리고 '가져오는 중'을 보여 준다
  const data = got && got.key === query ? got.data : null;
  const loading = !!query && !data;

  function standHere() {
    if (!navigator.geolocation) {
      setMsg("이 휴대폰에서는 위치를 쓸 수 없습니다.");
      return;
    }
    setLocating(true);
    setMsg("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        props.onSaveSpot({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setMsg("위치를 가져오지 못했습니다. 휴대폰 위치 켜기를 확인해 주세요.");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  const head = (
    <button
      onClick={() => setOpen((o) => !o)}
      aria-expanded={open}
      style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", border: "none", background: "transparent", padding: 0, textAlign: "left", color: C.ink }}
    >
      <div style={{ width: 56, height: 56, borderRadius: 18, background: C.waterSoft, color: C.water, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 30 }} aria-hidden="true">
        🛰
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.2 }}>위성으로 본 내 밭</div>
        <div style={{ fontSize: 15, color: C.sub, fontWeight: 700 }}>
          {data?.image ? `${Number(data.image.date.slice(5, 7))}월 ${Number(data.image.date.slice(8, 10))}일 위성 사진` : "5일마다 위성이 밭을 찍어요"}
        </div>
      </div>
      <span style={{ fontSize: 22, color: C.sub }} aria-hidden="true">{open ? "▴" : "▾"}</span>
    </button>
  );

  const card = { background: "#fff", borderRadius: 20, padding: 16, marginTop: 12, boxShadow: "0 1px 0 #d9e2d8", borderLeft: `8px solid ${C.water}` } as const;

  if (!spot) {
    return (
      <div style={card} data-testid="sat-card">
        {head}
        {open && (
          <>
            <div style={{ marginTop: 10, fontWeight: 700 }}>
              위성은 밭 자리를 정확히 알아야 볼 수 있어요. <b>밭에 서서</b> 아래 단추를 한 번 눌러 주세요.
            </div>
            <button
              data-testid="sat-here"
              onClick={standHere}
              disabled={locating}
              style={{ width: "100%", minHeight: 64, borderRadius: 18, border: "none", background: C.water, color: "#fff", fontSize: 20, fontWeight: 900, marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <Icon name="pin" size={26} />
              {locating ? "위치 찾는 중…" : "지금 서 있는 곳이 내 밭"}
            </button>
            {msg && <div style={{ marginTop: 8, color: C.alert, fontWeight: 800 }}>{msg}</div>}
          </>
        )}
      </div>
    );
  }

  const advice = data?.ok ? satAdvice(data.series, data.image, field.type, todayYmd()) : [];
  const last = data?.ok ? [...data.series].reverse().find((p) => p.ndvi !== null) : undefined;
  const askPhoto = advice.some((a) => a.askPhoto);
  const tone = { warn: [C.alertSoft, C.alert], watch: [C.amberSoft, C.amber], good: [C.leafSoft, C.leaf], info: [C.waterSoft, C.water] } as const;

  return (
    <div style={card} data-testid="sat-card">
      {head}
      {open && (
        <>
          {loading && (
            <div style={{ marginTop: 12, fontWeight: 800, color: C.sub }} data-testid="sat-loading">
              위성 사진을 가져오는 중입니다… 처음에는 30초쯤 걸려요.
            </div>
          )}
          {data && !data.ok && <div style={{ marginTop: 12, fontWeight: 800, color: C.alert }}>{data.error ?? "위성 자료를 가져오지 못했습니다."}</div>}
          {data?.ok && (
            <>
              {data.image && (
                <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                  <Pic img={data.image} kind="rgb" label="실제 사진" />
                  <Pic img={data.image} kind="ndvi" label="작물 건강 지도" />
                </div>
              )}
              {data.image && (
                <div style={{ display: "flex", justifyContent: "center", gap: 12, fontSize: 14, fontWeight: 800, color: C.sub, marginTop: 4 }} aria-hidden="true">
                  <span><span style={{ color: "#28964a" }}>■</span> 무성</span>
                  <span><span style={{ color: "#d6be34" }}>■</span> 보통</span>
                  <span><span style={{ color: "#d64034" }}>■</span> 약함·맨땅</span>
                  <span>○ 내 밭</span>
                </div>
              )}
              {last && last.ndvi !== null && (
                <div style={{ marginTop: 10, fontWeight: 900, fontSize: 18 }} data-testid="sat-now">
                  지금 내 밭: {greenWord(last.ndvi)} <span style={{ color: C.sub, fontSize: 15 }}>(활력 {Math.round(last.ndvi * 100)}점)</span>
                </div>
              )}
              {advice.map((a, i) => (
                <div key={i} style={{ marginTop: 10, background: tone[a.level][0], borderRadius: 14, padding: 12, borderLeft: `6px solid ${tone[a.level][1]}` }} data-testid={`sat-advice-${a.level}`}>
                  <div style={{ fontWeight: 900 }}>{a.title}</div>
                  <div style={{ fontWeight: 600, fontSize: 16, color: C.ink }}>{a.body}</div>
                </div>
              ))}
              {askPhoto && (
                <div style={{ marginTop: 6 }}>
                  <div style={{ fontWeight: 900, marginTop: 8 }}>약해 보이는 곳을 찍어 진단받기</div>
                  {props.photo}
                </div>
              )}
              <Trend series={data.series} />
              <div style={{ fontSize: 13, color: C.sub, marginTop: 8, fontWeight: 600 }}>
                자료: {data.source}. 한 칸이 10m라 작은 밭은 몇 칸으로만 보입니다. 동그라미는 등록한 평수로 그린 대략의 밭입니다.
              </div>
            </>
          )}
          <button
            onClick={standHere}
            disabled={locating}
            style={{ border: "none", background: "transparent", color: C.water, fontWeight: 800, fontSize: 15, marginTop: 8, padding: 0, textDecoration: "underline" }}
          >
            {locating ? "위치 찾는 중…" : "밭 자리 다시 잡기 (밭에 서서 누르기)"}
          </button>
          {msg && <div style={{ marginTop: 6, color: C.alert, fontWeight: 800 }}>{msg}</div>}
        </>
      )}
    </div>
  );
}
