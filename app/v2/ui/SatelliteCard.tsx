"use client";

// 위성으로 본 내 밭 — 농사일지 첫 화면 카드
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Field, FieldSpot } from "../lib/store";
import { FieldMap } from "./FieldMap";
import type { SatImage, SatPoint } from "../lib/satellite";
import { greenWord, ndviColor, satAdvice } from "../lib/satAdvice";
import { REGIONS } from "../lib/regions";
import { C, Icon } from "./graphics";
import { hasDirect, lookupDirect, type Lookup } from "../lib/vworldClient";
import type { Parcel } from "../lib/vworldParse";

type SatData = { ok: boolean; series: SatPoint[]; image: SatImage | null; source: string; error?: string };

/** 밭 자리를 정확히 아는지: 직접 찍은 자리 > 등록할 때 휴대폰 위치 (시청 좌표는 밭 자리가 아니다) */
export function spotOf(f: Field | null | undefined): FieldSpot | null {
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
        {img.ring && img.ring.length >= 3 ? (
          <svg viewBox={`0 0 ${img.w} ${img.h}`} preserveAspectRatio="none" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            <polygon points={img.ring.map((p) => p.join(",")).join(" ")} fill="none" stroke="#fff" strokeWidth={0.5} />
          </svg>
        ) : (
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
        )}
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

// 위성 활력 판정은 실제 밭과 맞춰 본 적이 없어 껐다 (대표님 지시 2026-12-08). 밭 위치·지번·경계만 남긴다.
// 검증을 마치면 true 로 되돌린다.
const SAT_ON = false;

export function SatelliteCard(props: {
  field: Field;
  onSaveSpot: (spot: FieldSpot | null) => void;
  photo: ReactNode; // 진단 사진 찍기 단추
}) {
  const { field } = props;
  const spot = spotOf(field);
  const [got, setGot] = useState<{ key: string; data: SatData } | null>(null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState("");
  // 첫 화면에서는 접어 둔다. 누르면 펼쳐지고, 다시 누르면 접힌다 (대표님 지시 2026-12-09)
  const [open, setOpen] = useState(false);
  // 항공사진 지도(브이월드)를 쓸 수 있는지, 그리고 지도에서 밭 고르기
  const [mapOn, setMapOn] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pick, setPick] = useState<FieldSpot | null>(null);
  const [pickArea, setPickArea] = useState(0);
  const [mapAt, setMapAt] = useState<{ lat: number; lon: number } | null>(null);
  const [addrQ, setAddrQ] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/v2/vworld/parcel?ping=1")
      .then((r) => r.json())
      .then((d) => alive && setMapOn(!!d?.on || hasDirect()))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function lookup(q: string) {
    setBusy(true);
    setMsg("");
    try {
      // 휴대폰에서 브이월드를 바로 부르고, 안 되면 우리 서버를 거쳐 한 번 더
      let d: Lookup | { ok: boolean; error?: string; lat: number; lon: number; parcel?: Parcel | null } | null = null;
      if (hasDirect()) {
        const sp = new URLSearchParams(q);
        const text = sp.get("q");
        d = await lookupDirect(text ? { text } : { lat: Number(sp.get("lat")), lon: Number(sp.get("lon")) }).catch(() => null);
      }
      if (!d) d = await fetch(`/api/v2/vworld/parcel?${q}`).then((r) => r.json());
      if (!d?.ok) setMsg(d?.error ?? "지도 자료를 가져오지 못했습니다.");
      else {
        setMapAt({ lat: d.lat, lon: d.lon });
        if (d.parcel) {
          setPick({ lat: d.parcel.lat, lon: d.parcel.lon, ring: d.parcel.ring, addr: d.parcel.addr, jimok: d.parcel.jimok });
          setPickArea(d.parcel.areaM2);
        } else {
          setPick({ lat: d.lat, lon: d.lon });
          setPickArea(0);
          setMsg("이 자리의 지번 경계를 찾지 못했습니다. 지도에서 밭을 한 번 더 눌러 보세요.");
        }
      }
    } catch {
      setMsg("지도 자료를 가져오지 못했습니다.");
    }
    setBusy(false);
  }

  const lat = spot?.lat, lon = spot?.lon, area = field.area;
  const query = (() => {
    if (lat === undefined || lon === undefined) return "";
    const q = new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5) });
    if (area) q.set("area", String(area));
    if (spot?.ring && spot.ring.length >= 3) q.set("ring", spot.ring.map((p) => p.join(",")).join(";"));
    return q.toString();
  })();
  useEffect(() => {
    if (!query || !SAT_ON) return;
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
  const loading = SAT_ON && !!query && !data;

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
        if (mapOn) {
          setPicking(true);
          void lookup(`lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`);
        } else props.onSaveSpot({ lat: pos.coords.latitude, lon: pos.coords.longitude });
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
      <div style={{ width: open ? 56 : 44, height: open ? 56 : 44, borderRadius: open ? 18 : 14, background: C.waterSoft, color: C.water, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: open ? 30 : 24 }} aria-hidden="true">
        {SAT_ON ? "🛰" : "📍"}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: open ? 22 : 19, fontWeight: 900, lineHeight: 1.2 }}>{SAT_ON ? "위성으로 본 내 밭" : "내 밭 위치"}</div>
        <div style={{ fontSize: 15, color: C.sub, fontWeight: 700 }}>
          {!SAT_ON
            ? spot?.addr
              ? `${spot.addr}${spot.jimok ? ` · ${spot.jimok}` : ""}`
              : "지번으로 내 밭을 등록해요"
            : data?.image
              ? `${Number(data.image.date.slice(5, 7))}월 ${Number(data.image.date.slice(8, 10))}일 위성 사진`
              : "5일마다 위성이 밭을 찍어요"}
        </div>
      </div>
      <span data-testid="sat-toggle" style={{ flexShrink: 0, minHeight: 40, padding: "0 12px", borderRadius: 12, background: C.waterSoft, color: C.water, fontSize: 16, fontWeight: 900, display: "flex", alignItems: "center", gap: 4 }}>
        {open ? "닫기 ▴" : "열기 ▾"}
      </span>
    </button>
  );

  const card = { background: "#fff", borderRadius: 20, padding: 16, marginTop: 12, boxShadow: "0 1px 0 #d9e2d8", borderLeft: `8px solid ${C.water}` } as const;

  // 지도를 처음 펼 자리: 고른 자리 → 저장된 밭 → 밭 좌표 → 밭의 시·군(군청 부근)
  const regionAt = field.region ? REGIONS.find((r) => r.name === field.region) : undefined;
  const start =
    mapAt ??
    spot ??
    (field.lat !== undefined && field.lon !== undefined ? { lat: field.lat, lon: field.lon } : regionAt ? { lat: regionAt.lat, lon: regionAt.lon } : null);
  if (mapOn && start && (picking || !spot)) {
    return (
      <div style={card} data-testid="sat-card">
        {head}
        {open && (
          <>
            <div style={{ marginTop: 10, fontWeight: 800 }}>지도를 끌어서 옮기고, <b>내 밭을 손가락으로 눌러</b> 주세요. 가는 선이 밭 경계(지적도)입니다.</div>
            <form
              style={{ display: "flex", gap: 8, marginTop: 8 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (addrQ.trim()) void lookup(`q=${encodeURIComponent(addrQ.trim())}`);
              }}
            >
              <input
                data-testid="sat-addr"
                value={addrQ}
                onChange={(e) => setAddrQ(e.target.value)}
                placeholder="지번 주소 (예: 홍성군 홍북읍 ○○리 123)"
                enterKeyHint="search"
                style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, border: "2px solid #cbd5e1", padding: "6px 10px", fontSize: 16 }}
              />
              <button type="submit" disabled={busy} style={{ minWidth: 64, borderRadius: 12, border: "none", background: C.water, color: "#fff", fontWeight: 900, fontSize: 16 }}>
                찾기
              </button>
            </form>
            <div style={{ marginTop: 8 }}>
              <FieldMap
                key={`${start.lat.toFixed(5)},${start.lon.toFixed(5)}`}
                lat={start.lat}
                lon={start.lon}
                zoom={mapAt || spot ? 18 : 15}
                height={320}
                ring={pick?.ring}
                onPick={(la, lo) => void lookup(`lat=${la.toFixed(6)}&lon=${lo.toFixed(6)}`)}
              />
            </div>
            {busy && <div style={{ marginTop: 6, fontWeight: 800, color: C.sub }}>밭 경계를 찾는 중…</div>}
            {pick && !busy && (
              <div style={{ marginTop: 8, fontWeight: 800 }} data-testid="sat-pick">
                {pick.addr || "찍은 자리"}
                {pick.jimok ? ` · ${pick.jimok}` : ""}
                {pickArea > 0 ? ` · 약 ${Math.round(pickArea / 3.3058).toLocaleString("ko-KR")}평` : ""}
              </div>
            )}
            {pick && (
              <button
                data-testid="sat-pick-ok"
                disabled={busy}
                onClick={() => {
                  props.onSaveSpot(pick);
                  setPicking(false);
                  setPick(null);
                }}
                style={{ width: "100%", minHeight: 60, borderRadius: 18, border: "none", background: C.leaf, color: "#fff", fontSize: 20, fontWeight: 900, marginTop: 8 }}
              >
                {pick.ring ? "노란 선 안이 내 밭 맞아요" : "경계선 없이 찍은 자리로 저장"}
              </button>
            )}
            <div style={{ display: "flex", gap: 14, marginTop: 8 }}>
              <button onClick={standHere} disabled={locating} style={{ border: "none", background: "transparent", color: C.water, fontWeight: 800, fontSize: 15, padding: 0, textDecoration: "underline" }}>
                {locating ? "위치 찾는 중…" : "지금 내 위치로 지도 옮기기"}
              </button>
              {spot && (
                <button onClick={() => { setPicking(false); setPick(null); }} style={{ border: "none", background: "transparent", color: C.sub, fontWeight: 800, fontSize: 15, padding: 0, textDecoration: "underline" }}>
                  그만두기
                </button>
              )}
            </div>
            {msg && <div style={{ marginTop: 6, color: C.alert, fontWeight: 800 }}>{msg}</div>}
          </>
        )}
      </div>
    );
  }

  if (!spot) {
    return (
      <div style={card} data-testid="sat-card">
        {head}
        {open && (
          <>
            <div style={{ marginTop: 10, fontWeight: 700 }}>
              {SAT_ON ? "위성은 밭 자리를 정확히 알아야 볼 수 있어요. " : "밭 자리를 등록해 두면 그 자리에 맞는 정보를 알려 드릴 수 있어요. "}
              <b>밭에 서서</b> 아래 단추를 한 번 눌러 주세요.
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

  if (!SAT_ON) {
    // 위성 판정 없이: 내 밭 항공사진·지적도와 주소만
    return (
      <div style={card} data-testid="sat-card">
        {head}
        {open && (
          <>
            {mapOn && (
              <div style={{ marginTop: 12 }}>
                <FieldMap key={`v${spot.lat},${spot.lon}`} lat={spot.lat} lon={spot.lon} zoom={17} height={240} ring={spot.ring} />
                <div style={{ textAlign: "center", fontSize: 15, fontWeight: 800, marginTop: 4 }}>
                  {spot.ring ? "노란 선이 내 밭입니다" : "노란 동그라미가 저장한 자리입니다"} (끌어서 옮기고 ＋－로 확대)
                </div>
                <div style={{ fontSize: 13, color: C.sub, marginTop: 4, fontWeight: 600, textAlign: "center" }}>항공사진은 1~2년에 한 번 찍은 것이라 지금 모습과 다를 수 있습니다.</div>
              </div>
            )}
            {!mapOn && <div style={{ marginTop: 10, fontWeight: 700 }}>밭 자리를 저장해 두었습니다.</div>}
            <button
              onClick={() => (mapOn ? setPicking(true) : standHere())}
              disabled={locating}
              style={{ border: "none", background: "transparent", color: C.water, fontWeight: 800, fontSize: 15, marginTop: 8, padding: 0, textDecoration: "underline" }}
            >
              {mapOn ? "밭 자리 다시 고르기 (지도에서)" : locating ? "위치 찾는 중…" : "밭 자리 다시 잡기 (밭에 서서 누르기)"}
            </button>
            {msg && <div style={{ marginTop: 6, color: C.alert, fontWeight: 800 }}>{msg}</div>}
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
                mapOn ? (
                  // 항공사진은 크게 한 줄로 — 끌어서 옮기고, 두 손가락이나 ＋－로 확대한다
                  <div style={{ marginTop: 12 }}>
                    <figure style={{ margin: 0 }}>
                      <FieldMap key={`v${spot.lat},${spot.lon}`} lat={spot.lat} lon={spot.lon} zoom={17} height={240} ring={spot.ring} />
                      <figcaption style={{ textAlign: "center", fontSize: 15, fontWeight: 800, marginTop: 4 }}>내 밭 항공사진 (끌어서 옮기고 ＋－로 확대)</figcaption>
                    </figure>
                    <div style={{ maxWidth: 260, margin: "10px auto 0" }}>
                      <Pic img={data.image} kind="ndvi" label="작물 건강 지도" />
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                    <Pic img={data.image} kind="rgb" label="실제 사진" />
                    <Pic img={data.image} kind="ndvi" label="작물 건강 지도" />
                  </div>
                )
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
                자료: {data.source}. 한 칸이 10m라 작은 밭은 몇 칸으로만 보입니다. {spot.ring ? "흰 선은 지번 경계입니다." : "동그라미는 등록한 평수로 그린 대략의 밭입니다."}
              </div>
            </>
          )}
          {spot.addr && <div style={{ fontSize: 14, color: C.sub, fontWeight: 700, marginTop: 6 }}>{spot.addr}{spot.jimok ? ` · ${spot.jimok}` : ""}</div>}
          <button
            onClick={() => (mapOn ? setPicking(true) : standHere())}
            disabled={locating}
            style={{ border: "none", background: "transparent", color: C.water, fontWeight: 800, fontSize: 15, marginTop: 8, padding: 0, textDecoration: "underline" }}
          >
            {mapOn ? "밭 자리 다시 고르기 (지도에서)" : locating ? "위치 찾는 중…" : "밭 자리 다시 잡기 (밭에 서서 누르기)"}
          </button>
          {msg && <div style={{ marginTop: 6, color: C.alert, fontWeight: 800 }}>{msg}</div>}
        </>
      )}
    </div>
  );
}
