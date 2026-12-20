// app/v2/ui/graphics.tsx
// 글씨 대신 그림으로 보여 주는 조각들. 색의 뜻은 화면 어디서나 같다: 파랑 = 물, 주황 = 약, 초록 = 해도 됨, 빨강 = 조심.
import type { CSSProperties, ReactNode } from "react";
import { TANK_PRESETS, doseAmountPerTank } from "../lib/logic";
import type { PlanViz, WeatherDay } from "../lib/logic";
import type { MixCheck } from "../lib/mixCheck";
import type { Sprayer } from "../lib/store";

export const C = {
  ink: "#17261c",
  sub: "#5b6b60",
  leaf: "#1f6b3b",
  leafSoft: "#e3f1e6",
  sprout: "#8cc63f",
  water: "#2f9bd6",
  waterSoft: "#e1f1fa",
  dose: "#f28c1e",
  doseSoft: "#fdeeda",
  alert: "#cf3f2e",
  alertSoft: "#fbe7e3",
  amber: "#b45309",
  amberSoft: "#fbefd9",
  paper: "#f3f6ef",
  line: "#d9e2d8",
};

type IconName =
  | "scan" | "bottle" | "camera" | "album" | "sprout" | "shovel" | "book" | "drone" | "backpack" | "drum"
  | "calendar" | "repeat" | "drop" | "field" | "check" | "cross" | "question" | "sun" | "rain" | "wind" | "heat" | "mic" | "search" | "bell" | "pin";

const PATHS: Record<IconName, ReactNode> = {
  scan: (
    <>
      <path d="M4 9V6a2 2 0 0 1 2-2h3M20 9V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3M20 15v3a2 2 0 0 1-2 2h-3" />
      <path d="M8 15c0-4 3-7 8-7 0 5-3 8-7 8M8 16l4-4" />
    </>
  ),
  bottle: (
    <>
      <path d="M10 3h4v3l2 3v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V9l2-3z" />
      <path d="M8 12h8M8 16h8" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  album: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 16l5-5 4 4 3-3 6 5" />
      <circle cx="16" cy="9" r="1.3" />
    </>
  ),
  sprout: <path d="M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2.5-5 7-5 0 4-3 5-7 5z" />,
  shovel: <path d="M14 3l7 7M17.5 6.5L9 15M9 15l-4 1-2 5 5-2 1-4z" />,
  book: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M8 8h7M8 12h7" />
    </>
  ),
  drone: (
    <>
      <rect x="9" y="10" width="6" height="4" rx="1" />
      <path d="M9 11L5 8M15 11l4-3M9 13l-4 3M15 13l4 3M2.5 8h5M16.5 8h5M12 14v3M10 19l2-2 2 2" />
    </>
  ),
  backpack: (
    <>
      <rect x="6" y="6" width="10" height="14" rx="2" />
      <path d="M9 6V4h4v2M16 10h2a2 2 0 0 1 2 2v2l2 3M6 10H4v6" />
    </>
  ),
  drum: (
    <>
      <rect x="5" y="4" width="14" height="16" rx="2" />
      <path d="M5 9h14M5 15h14M10 4V2h4v2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  repeat: <path d="M4 12a8 8 0 0 1 14-5l2-2v6h-6l2-2M20 12a8 8 0 0 1-14 5l-2 2v-6h6l-2 2" />,
  drop: <path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" />,
  field: <path d="M3 18l4-10h10l4 10zM9 8l-1.5 10M15 8l1.5 10M5.5 13h13" />,
  check: <path d="M5 12.500l4.5 4.500L19 7.5" />,
  cross: <path d="M6 6l12 12M18 6L6 18" />,
  question: (
    <>
      <path d="M9 9a3 3 0 1 1 4.5 2.600c-1 .600-1.5 1.2-1.5 2.4" />
      <circle cx="12" cy="18" r=".6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
    </>
  ),
  rain: <path d="M7 15a4 4 0 0 1 .500-8 5 5 0 0 1 9.5 1.500A3.5 3.5 0 0 1 17 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3" />,
  wind: <path d="M3 9h10a2.5 2.5 0 1 0-2.5-2.500M3 13h15a2.5 2.5 0 1 1-2.5 2.500M3 17h7" />,
  heat: (
    <>
      <path d="M10 4a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z" />
      <path d="M12 9v7" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M16 16l5 5" />
    </>
  ),
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  pin: (
    <>
      <path d="M12 21c4-5 6-8 6-11a6 6 0 0 0-12 0c0 3 2 6 6 11z" />
      <circle cx="12" cy="10" r="2" />
    </>
  ),
};

export function Icon(props: { name: IconName; size?: number; color?: string; style?: CSSProperties }) {
  const s = props.size ?? 24;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke={props.color ?? "currentColor"}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0, ...props.style }}
    >
      {PATHS[props.name]}
    </svg>
  );
}

export function rigIcon(s: Sprayer | undefined): IconName {
  return s === "드론" ? "drone" : s === "동력" ? "drum" : s === "등짐" ? "backpack" : "bottle";
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString("ko-KR");

/** 통 하나: 파란 물이 차 있고, 주황 방울(약)이 들어간다 */
function TankShape(props: { w: number; h: number; fill: number; drone?: boolean }) {
  const { w, h } = props;
  const fill = Math.max(0.06, Math.min(1, props.fill));
  const body = { x: w * 0.12, y: h * 0.16, w: w * 0.76, h: h * 0.8 };
  const level = body.y + body.h * (1 - fill);
  const id = `clip-${Math.round(w)}-${Math.round(fill * 100)}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <rect x={body.x} y={body.y} width={body.w} height={body.h} rx={w * 0.12} />
        </clipPath>
      </defs>
      <rect x={w * 0.36} y={h * 0.03} width={w * 0.28} height={h * 0.15} rx={w * 0.04} fill={C.ink} />
      <rect x={body.x} y={body.y} width={body.w} height={body.h} rx={w * 0.12} fill="#fff" stroke={C.ink} strokeWidth={Math.max(2, w * 0.035)} />
      <g clipPath={`url(#${id})`}>
        <rect x={body.x} y={level} width={body.w} height={body.h} fill={C.water} opacity={0.85} />
        <path
          d={`M${body.x} ${level} q ${body.w / 8} ${-h * 0.03} ${body.w / 4} 0 t ${body.w / 4} 0 t ${body.w / 4} 0 t ${body.w / 4} 0 V ${level + 6} H ${body.x} z`}
          fill="#fff"
          opacity={0.35}
        />
      </g>
      <rect x={body.x} y={body.y} width={body.w} height={body.h} rx={w * 0.12} fill="none" stroke={C.ink} strokeWidth={Math.max(2, w * 0.035)} />
    </svg>
  );
}

/** 결과 화면의 주인공: "이 통 한 통에 약 이만큼" */
export function TankDose(props: { viz: PlanViz; sprayer?: Sprayer; noun?: string }) {
  const v = props.viz;
  const drone = v.kind === "drone";
  const mal = !drone && v.tankL >= 20 ? Math.round((v.tankL / 20) * 10) / 10 : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "6px 0" }}>
      <div style={{ textAlign: "center", flexShrink: 0 }}>
        <TankShape w={92} h={120} fill={1} />
        <div style={{ fontWeight: 900, fontSize: 17, marginTop: 2, color: C.water }}>
          {drone ? "드론 " : "물 "}
          {fmt(v.tankL)}L
        </div>
        {mal > 0 && <div style={{ fontSize: 13, fontWeight: 800, color: C.water, lineHeight: 1.2 }}>{fmt(mal)}말</div>}
      </div>
      <div style={{ fontSize: 34, fontWeight: 900, color: C.sub }}>+</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <svg width={40} height={52} viewBox="0 0 40 52" aria-hidden="true">
            <path d="M20 3c9 12 15 20 15 29a15 15 0 0 1-30 0c0-9 6-17 15-29z" fill={C.dose} />
            <path d="M12 33a8 8 0 0 0 6 8" stroke="#fff" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.7} />
          </svg>
          <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.05, color: C.ink, letterSpacing: -0.5, overflowWrap: "anywhere" }}>{v.perTank}</div>
        </div>
        <div style={{ fontSize: 16, fontWeight: 800, color: C.dose, marginTop: 4 }}>{props.noun ?? "약"} · {v.dilution.toLocaleString("ko-KR")}배</div>
      </div>
    </div>
  );
}

/** 통 크기 빠른 선택 (20L·500L·1,000L·2,000L) + 한눈에 보는 약량 표 (2026-12-20 대표님 지시) */
export function TankPicker(props: {
  dilution: number;
  selected: number;
  powder?: boolean | null;
  noun?: string;
  onPick: (liters: number) => void;
}) {
  const noun = props.noun ?? "약";
  return (
    <div data-testid="tank-picker" style={{ marginTop: 12 }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: C.sub }}>통 크기 (누르면 바로 바뀝니다)</div>
      <div
        role="group"
        aria-label="약통 크기"
        style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6, marginTop: 6 }}
      >
        {TANK_PRESETS.map((p) => {
          const on = Math.abs(p.liters - props.selected) < 0.01;
          return (
            <button
              key={p.liters}
              type="button"
              data-testid={`tank-size-${p.liters}`}
              aria-pressed={on}
              onClick={() => props.onPick(p.liters)}
              style={{
                borderRadius: 12,
                border: `2px solid ${on ? C.leaf : C.line}`,
                background: on ? C.leaf : "#fff",
                color: on ? "#fff" : C.ink,
                padding: "5px 2px",
                minHeight: 52,
                fontWeight: 900,
                lineHeight: 1.15,
                cursor: "pointer",
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 900 }}>{p.liters.toLocaleString("ko-KR")}L</div>
              <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.9 }}>({p.mal}말)</div>
            </button>
          );
        })}
      </div>
      <div
        data-testid="tank-quickref"
        style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6, marginTop: 6 }}
      >
        {TANK_PRESETS.map((p) => {
          const on = Math.abs(p.liters - props.selected) < 0.01;
          const amt = doseAmountPerTank(p.liters, props.dilution, props.powder);
          const cut = amt.indexOf(" (");
          const main = cut > 0 ? amt.slice(0, cut) : amt;
          const sub = cut > 0 ? amt.slice(cut + 1) : "";
          return (
            <div
              key={p.liters}
              data-testid={`tank-ref-${p.liters}`}
              style={{
                borderRadius: 12,
                border: `1.5px solid ${on ? C.dose : "transparent"}`,
                background: on ? C.doseSoft : C.paper,
                padding: "5px 2px 6px",
                textAlign: "center",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: C.sub, lineHeight: 1.2 }}>
                {p.liters.toLocaleString("ko-KR")}L·{p.mal}말
              </div>
              <div style={{ fontSize: 14, fontWeight: 900, color: C.dose, lineHeight: 1.2 }}>{main}</div>
              {sub && <div style={{ fontSize: 11, fontWeight: 800, color: C.dose, lineHeight: 1.15 }}>{sub}</div>}
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 12, color: C.sub, marginTop: 4 }}>
        한 통에 넣는 {noun} 양 — 물 {props.dilution.toLocaleString("ko-KR")}배 기준
      </div>
    </div>
  );
}

/** 밭 전체: 통이 몇 개 필요한지 통 그림을 늘어놓는다 */
export function TankRow(props: { viz: PlanViz; noun?: string }) {
  const v = props.viz;
  if (!v.area || v.tanks <= 0) return null;
  const drone = v.kind === "drone";
  const n = v.tanks;
  const full = Math.floor(n + 0.05);
  const partial = full === 0 ? n : n - full;
  const hasPartial = partial > 0.08;
  const count = full + (hasPartial || full === 0 ? 1 : 0) || 1;
  const show = Math.min(count, 7);
  const main = drone
    ? `${Math.max(1, Math.ceil(n - 0.02))}번 비행`
    : n < 0.95
      ? `약 ${fmt(n)}통`
      : hasPartial
        ? `${full}통 가득 + ${fmt(partial * v.tankL)}L`
        : `${full}통`;
  const restNote = !drone && n < 0.95 ? `${fmt(v.tankL)}L 통 1개에 다 들어감 · 남는 물 약 ${fmt(v.tankL - v.waterL)}L` : "";
  return (
    <div data-testid="tank-row" style={{ background: C.paper, borderRadius: 14, padding: 12, marginTop: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <Icon name="field" size={22} color={C.leaf} style={{ alignSelf: "center" }} />
        <span style={{ fontSize: 20, fontWeight: 900 }}>{v.area.toLocaleString("ko-KR")}평 전체</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
        {Array.from({ length: show }).map((_, i) => {
          const last = i === show - 1;
          const f = count <= 7 && last && hasPartial ? partial : full === 0 ? n : 1;
          return <TankShape key={i} w={30} h={40} fill={f} />;
        })}
        {count > 7 && <span style={{ fontSize: 18, fontWeight: 900, color: C.sub, marginLeft: 4 }}>…</span>}
        <span style={{ fontSize: 26, fontWeight: 900, marginLeft: 8, lineHeight: 1.1 }}>{main}</span>
      </div>
      {restNote && <div style={{ fontSize: 15, fontWeight: 800, color: C.sub, marginTop: 4 }}>{restNote}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <div style={{ flex: 1, background: C.waterSoft, borderRadius: 12, padding: "8px 10px" }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.water }}>{drone ? "뿌릴 양" : "물"}</div>
          <div style={{ fontSize: 24, fontWeight: 900 }}>{fmt(v.waterL)}L</div>
        </div>
        <div style={{ flex: 1, background: C.doseSoft, borderRadius: 12, padding: "8px 10px" }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.dose }}>{props.noun ?? "약"}</div>
          <div style={{ fontSize: 24, fontWeight: 900 }}>{v.total}</div>
        </div>
      </div>
    </div>
  );
}

/** 농약 혼용 여부 — 자료에 적힌 글자만 보여 준다 (주황 = 주의, 초록 = 가능, 회색 = 확인 전) */
export function MixBox(props: { mix: MixCheck }) {
  const m = props.mix;
  const tone = m.status === "warning" ? C.amber : m.status === "allowed" ? C.leaf : C.sub;
  const bg = m.status === "warning" ? C.amberSoft : m.status === "allowed" ? C.leafSoft : C.paper;
  const border = m.status === "warning" ? C.amber : m.status === "allowed" ? C.leaf : C.line;
  const icon: IconName = m.status === "warning" ? "cross" : m.status === "allowed" ? "check" : "question";
  return (
    <div
      data-testid="mix-box"
      data-status={m.status}
      style={{ background: bg, borderRadius: 14, border: `2px solid ${border}`, padding: "10px 12px", marginTop: 10 }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ width: 26, height: 26, borderRadius: 13, background: border, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon name={icon} size={17} color="#fff" />
        </span>
        <span style={{ fontSize: 15, fontWeight: 800, color: tone }}>농약 혼용 여부</span>
      </div>
      <div data-testid="mix-headline" style={{ fontSize: 19, fontWeight: 900, color: tone, marginTop: 4, lineHeight: 1.3 }}>
        {m.headline}
      </div>
      {m.detail && <div style={{ fontSize: 15, fontWeight: 700, color: C.ink, marginTop: 2 }}>{m.detail}</div>}
      {m.quotes.length > 0 && (
        <div style={{ marginTop: 6 }}>
          {m.quotes.map((q, i) => (
            <div key={i} data-testid={`mix-quote-${i}`} style={{ fontSize: 15, fontWeight: 700, color: C.ink, marginTop: i ? 4 : 0, borderLeft: `3px solid ${border}`, paddingLeft: 8 }}>
              “{q}”
            </div>
          ))}
        </div>
      )}
      {m.source && (
        <div data-testid="mix-source" style={{ fontSize: 12, color: C.sub, marginTop: 6 }}>
          출처: {m.source}
        </div>
      )}
    </div>
  );
}

/** 지켜야 할 숫자 세 개: 희석 · 수확 전 며칠 · 몇 번까지 */
export function SafetyTiles(props: { dilution?: string | null; phiDays?: number | null; maxCount?: number | null; used?: number }) {
  const tiles: { icon: IconName; big: string; small: string; dots?: ReactNode; tone?: string }[] = [];
  if (props.dilution) tiles.push({ icon: "drop", big: props.dilution, small: "희석" });
  if (typeof props.phiDays === "number") tiles.push({ icon: "calendar", big: `${props.phiDays}일`, small: "수확 전까지" });
  if (typeof props.maxCount === "number") {
    const max = props.maxCount;
    const used = Math.min(props.used ?? 0, max);
    tiles.push({
      icon: "repeat",
      big: `${max}회`,
      small: used > 0 ? `이내 · ${used}번 침` : "이내",
      tone: used >= max ? C.alert : undefined,
      dots: (
        <div style={{ display: "flex", gap: 4, justifyContent: "center", marginTop: 4 }}>
          {Array.from({ length: Math.min(max, 6) }).map((_, i) => (
            <span key={i} style={{ width: 10, height: 10, borderRadius: 5, background: i < used ? (used >= max ? C.alert : C.leaf) : C.line }} />
          ))}
        </div>
      ),
    });
  }
  if (tiles.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
      {tiles.map((t) => (
        <div key={t.small} style={{ flex: 1, textAlign: "center", border: `2px solid ${t.tone ?? C.line}`, borderRadius: 14, padding: "10px 4px", background: "#fff" }}>
          <Icon name={t.icon} size={22} color={t.tone ?? C.leaf} style={{ display: "block", margin: "0 auto 2px" }} />
          <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.15, color: t.tone ?? C.ink }}>{t.big}</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.sub }}>{t.small}</div>
          {t.dots}
        </div>
      ))}
    </div>
  );
}

/** 진단 확률 막대 */
export function Meter(props: { value: number; color?: string }) {
  const v = Math.max(0, Math.min(100, props.value));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }} aria-hidden="true">
      <div style={{ flex: 1, height: 12, borderRadius: 6, background: C.line, overflow: "hidden" }}>
        <div style={{ width: `${v}%`, height: "100%", borderRadius: 6, background: props.color ?? C.amber }} />
      </div>
      <div style={{ fontSize: 18, fontWeight: 900, minWidth: 48, textAlign: "right" }}>{v}%</div>
    </div>
  );
}

/** 오늘·내일 날씨를 그림 두 칸으로: 초록 = 쳐도 됨, 빨강 = 피하기 */
export function WeatherStrip(props: { days: WeatherDay[]; covered: boolean; region?: string; source?: string }) {
  const names = ["오늘", "내일"];
  const cells = props.days.slice(0, 2).map((d, i) => {
    const rain = !props.covered && (d.rainProb >= 60 || d.rainMm >= 1);
    const wind = !props.covered && d.windMs >= 5;
    const heat = d.tMax >= 30;
    const bad = rain || wind;
    const icon: IconName = rain ? "rain" : wind ? "wind" : heat ? "heat" : "sun";
    const verdict = rain ? "비 · 미루기" : wind ? "바람 · 아침저녁에" : heat ? "더움 · 아침저녁에" : "약 치기 좋음";
    const tone = bad ? C.alert : heat ? C.amber : C.leaf;
    const soft = bad ? C.alertSoft : heat ? C.amberSoft : C.leafSoft;
    return (
      <div key={d.date} style={{ flex: 1, background: soft, borderRadius: 14, padding: "10px 8px", textAlign: "center" }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: C.sub }}>{names[i]}</div>
        <Icon name={icon} size={36} color={tone} style={{ display: "block", margin: "2px auto" }} />
        <div style={{ fontSize: 17, fontWeight: 900, color: tone }}>{verdict}</div>
        <div style={{ fontSize: 14, color: C.sub, fontWeight: 700 }}>
          {Math.round(d.tMin)}~{Math.round(d.tMax)}° · 비 {Math.round(d.rainProb)}% · 바람 {Math.round(d.windMs)}m
        </div>
      </div>
    );
  });
  if (cells.length === 0) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: "flex", gap: 8 }}>{cells}</div>
      {(props.region || props.source) && (
        <div style={{ fontSize: 13, color: C.sub, marginTop: 4, textAlign: "right" }}>
          {[props.region, props.source].filter(Boolean).join(" · ")}
        </div>
      )}
    </div>
  );
}

/** 화면에는 안 보이지만 화면 읽어 주기(시각장애·음성)에는 들리는 글 */
export const srOnly: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
};
