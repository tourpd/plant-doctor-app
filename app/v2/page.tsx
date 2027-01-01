"use client";

// 포토닥터 2 — 사진만 찍으면 농사일지가 되는 화면
// 기존 진단 화면(/)은 건드리지 않고 /v2 에 따로 둔다.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, RefObject } from "react";
import {
  deleteEntry,
  getCurrentField,
  getEntries,
  getFields,
  newId,
  putEntry,
  safeThumb,
  saveFields,
  setCurrentField,
} from "./lib/store";
import { FertPanel } from "./ui/FertPanel";
import { InstallButton } from "./ui/InstallButton";
import { SatelliteCard } from "./ui/SatelliteCard";
import { AccountCard } from "./ui/AccountCard";
import { scheduleReminder, testPush } from "./lib/push";
import type { PushState } from "./lib/push";
import { prepareImageForUpload, SERVER_LIMIT } from "../../lib/clientImage";
import { C, Icon, Meter, MixBox, SafetyTiles, TankDose, TankPicker, TankRow, WeatherStrip, rigIcon, srOnly } from "./ui/graphics";
import type { Entry, FarmMode, FarmType, Field, Rig } from "./lib/store";
import { nearestRegion, searchRegions } from "./lib/regions";
import type { Region } from "./lib/regions";
import {
  addDays,
  buildAlerts,
  kafNewsUrl,
  matchUseIndex,
  niceDate,
  recommendFor,
  rotationWarning,
  rigLabel,
  rigsOf,
  smartTankL,
  sprayCount,
  sprayPlan,
  sprayerLabel,
  tankLabel,
  tankOptions,
  toCsv,
  today,
  weatherAdvice,
  worksFor,
} from "./lib/logic";
import type { WeatherDay } from "./lib/logic";
import { checkMix } from "./lib/mixCheck";
import { cropEmoji, similarCrops } from "./lib/crop";
import { flush as flushJournal, idOn, pendingCount, setShare as setSharePref, setIdOn, shareEntry, shareOn } from "./lib/journalShare";
import { getAccount } from "./lib/account";
import { shopProductFor } from "./lib/shopBuy";

type LabelUse = {
  method?: string;
  manual?: string;
  water_basis?: string;
  crop: string;
  target: string | null;
  dilution: string | null;
  dilution_x: number | null;
  per_10a_amount: number | null;
  per_10a_unit: string | null;
  spray_l_per_10a: number | null;
  timing: string | null;
  max_count: number | null;
  phi_days: number | null;
  drone?: boolean; // 드론(무인항공) 전용 사용법
};

type Label = {
  readable: boolean;
  need_more: string | null;
  product_name: string | null;
  maker: string | null;
  category: string;
  ingredient: string | null;
  moa_code: string | null;
  summary: {
    where: string | null;
    how_much: string | null;
    when: string | null;
    caution: string | null;
  } | null;
  uses: LabelUse[];
  my_use_index: number | null;
  source?: "official"; // 공식 등록 자료에서 찾은 제품
  source_label?: string; // 제조사 자료일 때 보일 출처
  variant?: string; // 같은 상표의 여러 제형을 구분하는 말
  npk?: { n: number; p: number; k: number } | null; // 비료 성분 %
  net_kg?: number | null; // 한 포대·병 kg
  powder?: boolean; // 가루 제품이면 약량을 g·kg으로 보여 준다 (제조사 자료)
  mix?: string | null; // 제품에 따로 적힌 혼용 표시 (있으면)
  note?: string | null; // 제품 비고 글 (있으면)
};

/** 브라우저 음성 인식 (크롬·삼성 인터넷). 없는 브라우저도 있다 */
type SpeechRec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
};

type Mode = "home" | "field" | "pick" | "label" | "record" | "saved" | "growth" | "work" | "diary" | "diag";

/** 사진 진단 결과 (원인마다 내 작물에 등록된 약이 붙어 온다) */
/** 환경·생리장해·영양결핍 원인에 붙는 비농약 농자재(영양·생육 보조) 추천 */
type MaterialRx = {
  for_cause: string;
  type: string;
  name: string;
  maker: string;
  ingredient: string;
  dilution: string | null;
  usage: string;
  volume_10a: string | null;
  timing: string;
  caution: string;
  source: string;
  legal_note?: string;
  shop_url?: string;
  image_url?: string;
};
type DiagCause = {
  name: string;
  kind: "병해" | "해충" | "생리장해" | "환경";
  confidence: number;
  why: string;
  how_to_tell?: string;
  field_check?: string;
  material_rx?: MaterialRx[];
  material_notice?: string | null;
  rx: { ok: boolean; code: string | null; target: string | null; total?: number; moa_groups?: number; products: Label[] } | null;
};
type Diagnosis = {
  readable: boolean;
  retake: string | null;
  crop_seen: string | null;
  crop_mismatch: boolean;
  rx_crop?: string | null;
  causes: DiagCause[];
  now: string[];
  dont: string[];
  check: string[];
  field_checks?: string[];
  prescription_state?: "ok" | "check_first" | "crop_mismatch" | "retake";
  materialRx?: MaterialRx[];
  material_rx?: MaterialRx[];
  material_notices?: { for_cause: string; notice: string }[];
};

const GREEN = "#1f6b3b";
const NOT_ON_LABEL = "라벨에서 확인되지 않음";
const NOT_IN_DATA = "자료에 적혀 있지 않음";
const FARM_TYPES: FarmType[] = ["노지", "시설하우스", "스마트팜"];
const FARM_MODES: { mode: FarmMode; icon: string; desc: string }[] = [
  { mode: "농사", icon: "🚜", desc: "논밭·과수원·하우스" },
  { mode: "텃밭", icon: "🥬", desc: "주말농장·마당 텃밭" },
  { mode: "베란다", icon: "🪴", desc: "화분·반려식물" },
];

const S: Record<string, CSSProperties> = {
  wrap: {
    maxWidth: 560,
    margin: "0 auto",
    // 안드로이드 3버튼 내비게이션·아이폰 홈 인디케이터에 맨 아래 버튼이 가리지 않게
    padding: "calc(16px + env(safe-area-inset-top, 0px)) 14px calc(96px + env(safe-area-inset-bottom, 0px))",
    fontSize: 18,
    lineHeight: 1.5,
    color: C.ink,
    background: C.paper,
    minHeight: "100vh",
    fontFamily: '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif',
    wordBreak: "keep-all",
  },
  bigBtn: {
    width: "100%",
    minHeight: 68,
    borderRadius: 18,
    border: "none",
    background: GREEN,
    boxShadow: "0 3px 0 #14502b",
    color: "#fff",
    fontSize: 22,
    fontWeight: 900,
    marginTop: 12,
  },
  subBtn: {
    width: "100%",
    minHeight: 54,
    borderRadius: 14,
    border: "2px solid #cbd5e1",
    background: "#fff",
    color: "#111",
    fontSize: 18,
    fontWeight: 800,
    marginTop: 10,
  },
  card: {
    background: "#fff",
    border: "none",
    borderRadius: 20,
    padding: 16,
    marginTop: 12,
    boxShadow: "0 1px 0 #d9e2d8",
  },
  warn: {
    background: C.alertSoft,
    border: `2px solid ${C.alert}`,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    fontWeight: 700,
  },
  input: {
    width: "100%",
    minHeight: 50,
    borderRadius: 12,
    border: "2px solid #cbd5e1",
    padding: "8px 12px",
    fontSize: 18,
    marginTop: 6,
    background: "#fff",
    boxSizing: "border-box",
  },
  label: { display: "block", fontWeight: 800, marginTop: 14 },
  linkBtn: {
    width: "100%",
    minHeight: 54,
    borderRadius: 14,
    border: "2px solid #cbd5e1",
    background: "#fff",
    color: "#111",
    fontSize: 18,
    fontWeight: 800,
    marginTop: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    textDecoration: "none",
    boxSizing: "border-box",
  },
};

function chip(on: boolean): CSSProperties {
  return {
    padding: "10px 14px",
    minHeight: 48,
    borderRadius: 999,
    border: `2px solid ${on ? GREEN : C.line}`,
    background: on ? GREEN : "#fff",
    color: on ? "#fff" : C.ink,
    fontSize: 17,
    fontWeight: 800,
  };
}

function modeOf(f: Field | null | undefined): FarmMode {
  return f?.mode ?? "농사";
}

// 마지막으로 고른 통 크기 (밭마다 localStorage에 기억)
const tankPrefKey = (field: string) => `pd2_tank_l:${field}`;
function readTankPref(field: string): number | null {
  if (typeof window === "undefined" || !field) return null;
  try {
    const v = Number(window.localStorage.getItem(tankPrefKey(field)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
function writeTankPref(field: string, liters: number) {
  if (typeof window === "undefined" || !field) return;
  try {
    window.localStorage.setItem(tankPrefKey(field), String(liters));
  } catch {
    /* 저장 못 해도 계산은 된다 */
  }
}

function fieldLine(f: Field): string {
  const mode = modeOf(f);
  return [
    mode === "농사" ? "" : mode,
    f.crop,
    f.area ? `${f.area}평` : "",
    f.pots ? `화분 ${f.pots}개` : "",
    mode === "농사" ? f.type ?? "" : "",
    f.region ?? "",
    rigsOf(f).map(rigLabel).join(" + "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 뒤면 사용법 표 촬영 안내 카드 (2026-12-20 대표님 지시) — 공식·제조사 자료에 없는 제품이거나 내 작물 사용법이 없을 때 */
function BackLabelGuide(props: {
  known: boolean;
  numbersOnly?: boolean;
  canRecordOnly: boolean;
  loading?: boolean;
  onFile: (f: File) => void;
}) {
  return (
    <div style={{ ...S.card, border: `2px solid ${GREEN}` }} data-testid="back-label-guide">
      <div style={{ fontSize: 22, fontWeight: 900, color: GREEN, display: "flex", alignItems: "center", gap: 8, lineHeight: 1.3 }}>
        <Icon name="camera" size={26} color={GREEN} />
        <span>뒷면 사용법 표를 한 번만 찍어 주세요</span>
      </div>
      <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.5, marginTop: 8 }}>
        {props.numbersOnly
          ? "공식·제조사 자료에 이 제품의 사용량 숫자가 아직 없습니다. 뒷면의 사용법 표를 한 번만 찍어 주시면, 저장해 두었다가 다음부터는(다른 농가도) 앞면만 찍어도 바로 사용법이 나옵니다."
          : props.known
            ? "공식 등록표에 이 작물의 사용법이 아직 없습니다. 뒷면의 사용법 표를 한 번만 찍어 주시면, 저장해 두었다가 다음부터는(다른 농가도) 앞면만 찍어도 바로 사용법이 나옵니다."
            : "공식 등록표에 아직 없는 제품(영양제·비료 등)입니다. 뒷면의 사용법 표를 한 번만 찍어 주시면, 저장해 두었다가 다음부터는(다른 농가도) 앞면만 찍어도 바로 사용법이 나옵니다."}
      </div>
      {props.canRecordOnly && (
        <div style={{ fontSize: 15, color: C.sub, fontWeight: 700, marginTop: 8 }}>
          사용법을 아직 몰라도 아래 <b>기록하기</b> 단추로 제품 이름만 먼저 일지에 남길 수 있습니다.
        </div>
      )}
      <PhotoButtons testid="more" disabled={props.loading} onFile={props.onFile} />
    </div>
  );
}

/** 사진 찍기 + 앨범에서 고르기 두 버튼 */
function PhotoButtons(props: {
  onFile: (f: File) => void;
  testid: string;
  disabled?: boolean;
  guard?: () => boolean;
  tone?: string;
}) {
  const cam = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) props.onFile(f);
  };
  const open = (ref: RefObject<HTMLInputElement | null>) => {
    if (props.guard && !props.guard()) return;
    ref.current?.click();
  };
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
      <input
        ref={cam}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid={`${props.testid}-camera`}
        onChange={onChange}
      />
      <input
        ref={album}
        type="file"
        accept="image/*"
        hidden
        data-testid={`${props.testid}-album`}
        onChange={onChange}
      />
      <button
        style={{ ...S.bigBtn, marginTop: 0, flex: 1.4, minHeight: 64, fontSize: 19, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, background: props.tone ?? GREEN, boxShadow: "none" }}
        disabled={props.disabled}
        aria-label="📷 사진 찍기"
        onClick={() => open(cam)}
      >
        <Icon name="camera" size={28} />
        찍기
      </button>
      <button
        style={{ ...S.subBtn, marginTop: 0, flex: 1, minHeight: 64, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
        disabled={props.disabled}
        aria-label="🖼 앨범에서 고르기"
        onClick={() => open(album)}
      >
        <Icon name="album" size={26} />
        앨범
      </button>
    </div>
  );
}

export default function PhotoDoctorV2() {
  const [mode, setMode] = useState<Mode>("home");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [curName, setCurName] = useState("");
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 밭 등록
  const [fName, setFName] = useState("");
  const [fCrop, setFCrop] = useState("");
  const [fArea, setFArea] = useState("");
  const [fType, setFType] = useState<FarmType>("노지");
  const [fMode, setFMode] = useState<FarmMode>("농사");
  const [fPots, setFPots] = useState("");
  const [fRigs, setFRigs] = useState<Rig[]>([{ sprayer: "등짐", tankL: 20 }]);
  const [rigIdx, setRigIdx] = useState(0);
  const [waterAdj, setWaterAdj] = useState(1);
  const [usedWater, setUsedWater] = useState("");
  const [fRegion, setFRegion] = useState<Region | null>(null);
  const [regionQ, setRegionQ] = useState("");
  const [locating, setLocating] = useState(false);
  const [weather, setWeather] = useState<WeatherDay[]>([]);
  const [weatherSource, setWeatherSource] = useState("");

  // 라벨 읽기
  const [label, setLabel] = useState<Label | null>(null);
  const [labelFiles, setLabelFiles] = useState<File[]>([]);
  const [thumb, setThumb] = useState("");
  const [diag, setDiag] = useState<Diagnosis | null>(null);
  const [diagThumb, setDiagThumb] = useState("");
  const [diagSaved, setDiagSaved] = useState(false);
  const [nameQ, setNameQ] = useState("");
  const [candidates, setCandidates] = useState<Label[]>([]);
  const [officialSource, setOfficialSource] = useState("");
  const [listening, setListening] = useState(false);

  // 기록 입력
  const [useIdx, setUseIdx] = useState(-1);
  // 내 작물에 등록되지 않은 약일 때, 다른 작물 사용법을 참고로 볼 작물
  const [otherCrop, setOtherCrop] = useState("");
  const [otherMore, setOtherMore] = useState(false);
  const [tankL, setTankL] = useState("20");
  const [tankPref, setTankPref] = useState<number | null>(null); // 농민이 고른 통 크기 (lt·500·1,000·2,000L, 밭마다 기억)
  const [amount, setAmount] = useState("");
  const [nextDays, setNextDays] = useState(0);
  const [memo, setMemo] = useState("");
  const [work, setWork] = useState("");
  const [saved, setSaved] = useState<Entry | null>(null);
  const [pushState, setPushState] = useState<PushState | "pending">("pending");
  const [diaryField, setDiaryField] = useState("");
  const [delId, setDelId] = useState(""); // 지우기 확인 중인 기록
  const [share, setShare] = useState(true); // 농가 통계로 보내는 중인가
  const [shareId, setShareId] = useState(false); // 가입 농가로 함께 보내기 (선택)
  const [pendingShare, setPendingShare] = useState(0);


  // 홈 화면에 깔 때 포토닥터가 아니라 "농사일지" 이름·그림으로 깔리게 한다 (이 화면에서만 바꾼다)
  useEffect(() => {
    const set = (sel: string, make: () => HTMLElement, attr: string, val: string) => {
      const el = (document.head.querySelector(sel) as HTMLElement | null) ?? document.head.appendChild(make());
      el.setAttribute(attr, val);
    };
    const link = (rel: string) => () => Object.assign(document.createElement("link"), { rel });
    const meta = (name: string) => () => Object.assign(document.createElement("meta"), { name });
    set('link[rel="manifest"]', link("manifest"), "href", "/farm-diary/manifest.json");
    set('link[rel="apple-touch-icon"]', link("apple-touch-icon"), "href", "/farm-diary/farm-diary-apple-180.png?v=3");
    set('link[rel="icon"]', link("icon"), "href", "/farm-diary/farm-diary-192.png?v=3");
    set('meta[name="apple-mobile-web-app-title"]', meta("apple-mobile-web-app-title"), "content", "농사일지");
    set('meta[name="theme-color"]', meta("theme-color"), "content", "#1f6b3a");
    // Next가 제목을 다시 쓰므로 한 박자 뒤에 맞춘다
    const t = setTimeout(() => (document.title = "포토닥터 농사일지"), 300);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const fs = getFields();
    setFields(fs);
    const cur = getCurrentField();
    setCurName(fs.some((f) => f.name === cur) ? cur : fs[0]?.name ?? "");
    setReady(true);
    getEntries()
      .then(setEntries)
      .catch(() => setError("이 휴대폰에서는 일지를 저장할 수 없습니다."));
    // 지난번에 신호가 없어 못 보낸 기록을 다시 보낸다
    setShare(shareOn());
    setShareId(idOn());
    setPendingShare(pendingCount());
    void flushJournal().then(() => setPendingShare(pendingCount()));
  }, []);

  // 밭을 바꾸면 그 밭에서 마지막으로 고른 통 크기를 불러온다
  useEffect(() => {
    setTankPref(curName ? readTankPref(curName) : null);
  }, [curName]);

  const cur = fields.find((f) => f.name === curName) ?? null;
  const curMode = modeOf(cur);
  const alerts = useMemo(() => buildAlerts(entries), [entries]);

  // 밭 위치의 날씨 (베란다는 실내라 보지 않는다)
  const wLat = curMode === "베란다" ? undefined : cur?.lat;
  const wLon = curMode === "베란다" ? undefined : cur?.lon;
  useEffect(() => {
    if (wLat === undefined || wLon === undefined) return;
    let alive = true;
    fetch(`/api/v2/weather?lat=${wLat}&lon=${wLon}`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setWeather(d?.ok && Array.isArray(d.days) ? (d.days as WeatherDay[]) : []);
        setWeatherSource(typeof d?.source === "string" ? d.source : "");
      })
      .catch(() => {
        if (alive) setWeather([]);
      });
    return () => {
      alive = false;
    };
  }, [wLat, wLon]);
  const hasWeather = wLat !== undefined && wLon !== undefined && weather.length > 0;
  const advice = cur && hasWeather ? weatherAdvice(weather, cur) : [];

  function resetForm() {
    setCandidates([]);
    setNameQ("");
    setLabel(null);
    setLabelFiles([]);
    setThumb("");
    setUseIdx(-1);
    setTankL(String(cur?.tankL ?? tankOptions(curMode)[0].liters));
    setWaterAdj(1);
    setUsedWater("");
    setAmount("");
    setNextDays(0);
    setMemo("");
    setWork("");
    setError("");
  }

  function goHome() {
    resetForm();
    setSaved(null);
    setMode("home");
  }

  function chooseField(name: string) {
    setCurName(name);
    setCurrentField(name);
  }

  function openFieldForm(f?: Field) {
    setFName(f?.name ?? "");
    setFCrop(f?.crop ?? "");
    setFArea(f?.area ? String(f.area) : "");
    setFType(f?.type ?? "노지");
    setFMode(modeOf(f));
    setFPots(f?.pots ? String(f.pots) : "");
    const first = tankOptions(modeOf(f))[0];
    const got = f ? rigsOf(f) : [];
    setFRigs(got.length > 0 ? got : [{ sprayer: first.sprayer, tankL: first.liters }]);
    setFRegion(
      f?.region && f.lat !== undefined && f.lon !== undefined
        ? { name: f.region, lat: f.lat, lon: f.lon }
        : null
    );
    setRegionQ("");
    setError("");
    setMode("field");
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setError("이 휴대폰에서는 위치를 쓸 수 없습니다. 지역 이름을 적어 주세요.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const near = nearestRegion(pos.coords.latitude, pos.coords.longitude);
        setFRegion({ name: near.name, lat: pos.coords.latitude, lon: pos.coords.longitude });
        setRegionQ("");
        setLocating(false);
      },
      () => {
        setError("위치를 가져오지 못했습니다. 지역 이름을 적어 주세요.");
        setLocating(false);
      },
      { timeout: 10000 }
    );
  }

  function saveField() {
    const name = fName.trim();
    const crop = fCrop.trim();
    if (!name || !crop) {
      setError("밭 이름과 작물은 꼭 적어 주세요.");
      return;
    }
    if (fMode !== "베란다" && !fRegion) {
      setError("지역을 골라 주세요. 지역에 따라 날씨와 방제 시기가 달라집니다.");
      return;
    }
    const area = Number(fArea);
    const pots = Number(fPots);
    const next: Field[] = [
      {
        name,
        crop,
        mode: fMode,
        area: fMode !== "베란다" && area > 0 ? area : undefined,
        pots: fMode === "베란다" && pots > 0 ? pots : undefined,
        type: fMode === "농사" ? fType : undefined,
        rigs: fRigs.filter((r) => r.tankL > 0),
        sprayer: fRigs[0]?.sprayer,
        tankL: fRigs[0]?.tankL,
        waterPer10a: fields.find((f) => f.name === name)?.waterPer10a,
        spot: fields.find((f) => f.name === name)?.spot,
        region: fRegion?.name,
        lat: fRegion?.lat,
        lon: fRegion?.lon,
      },
      ...fields.filter((f) => f.name !== name),
    ];
    setFields(next);
    saveFields(next);
    chooseField(name);
    setError("");
    setMode("home");
  }

  // ───── 라벨 사진 → AI 읽기 ─────
  /** 제품 하나를 결과 화면에 올린다 (공식 자료·라벨 읽기 공통) */
  function showProduct(raw: Label, files: File[], preferTarget = "") {
    if (!cur) return;
    const uses = Array.isArray(raw.uses) ? raw.uses : [];
    const ai = raw.my_use_index;
    // 내 장비 가운데 이 제품에 맞는 것을 먼저 고른다 (드론 전용 약이면 드론으로)
    const rigs = rigsOf(cur);
    const onlyDrone = uses.length > 0 && uses.every((u) => u.drone);
    const hasDroneRow = uses.some((u) => u.drone);
    let ri = rigIdx < rigs.length ? rigIdx : 0;
    if (onlyDrone) {
      const d = rigs.findIndex((r) => r.sprayer === "드론");
      if (d >= 0) ri = d;
    } else if (!hasDroneRow && rigs[ri]?.sprayer === "드론") {
      const d = rigs.findIndex((r) => r.sprayer !== "드론");
      if (d >= 0) ri = d;
    }
    setRigIdx(ri);
    const wantDrone = rigs[ri]?.sprayer === "드론";
    const want = preferTarget.replace(/\s+/g, "");
    const byTarget = want
      ? uses.findIndex(
          (u) =>
            matchUseIndex([u], cur.crop) === 0 &&
            !!u.drone === wantDrone &&
            (u.target ?? "").replace(/\s+|류$/g, "").length > 1 &&
            (want.includes((u.target ?? "").replace(/\s+|류$/g, "")) || (u.target ?? "").replace(/\s+/g, "").includes(want))
        )
      : -1;
    const fits =
      byTarget >= 0 ? byTarget : uses.findIndex((u) => matchUseIndex([u], cur.crop) === 0 && !!u.drone === wantDrone);
    const idx =
      fits >= 0
        ? fits
        : typeof ai === "number" && ai >= 0 && ai < uses.length
          ? ai
          : matchUseIndex(uses, cur.crop);
    setLabel({ ...raw, uses });
    setOtherCrop("");
    setOtherMore(false);
    setUseIdx(idx >= 0 ? idx : uses.length > 0 ? -2 : -1);
    setTankL(String(rigs[ri]?.tankL ?? tankOptions(modeOf(cur))[0].liters));
    setWaterAdj(1);
    setUsedWater("");
    setLabelFiles(files.slice(0, 2));
    setMode("label");
  }

  // ───── 제품 이름으로 찾기 (공식 등록 자료, AI를 쓰지 않는다) ─────
  async function searchName(raw: string) {
    const q = raw.trim();
    if (!cur) return;
    if (q.replace(/\s+/g, "").length < 2) {
      setError("제품 이름을 두 글자 이상 넣어 주세요.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v2/product?q=${encodeURIComponent(q)}&crop=${encodeURIComponent(cur.crop)}`);
      const data = await res.json().catch(() => null);
      if (!data) throw new Error(`서버가 응답하지 못했습니다. 잠시 뒤 다시 해 주세요. (코드: HTTP ${res.status})`);
      if (!data.ok) {
        throw new Error(`${data.error || "제품을 찾지 못했습니다."}${data.code ? ` (코드: ${data.code})` : ""}${data.detail ? ` [${data.detail}]` : ""}`);
      }
      const list = (Array.isArray(data.products) ? data.products : []) as Label[];
      setOfficialSource(typeof data.source === "string" ? data.source : "");
      setThumb("");
      if (list.length === 0) {
        // 자료에 없어도 일지 기록은 막지 않는다. 뒷면을 찍으면 사용법을 읽어 주고, 다음부터는 이름만으로 나온다
        showProduct(
          {
            readable: true,
            need_more: `'${q}'은(는) 아직 자료에 없습니다. 뒷면 사용법 표를 한 장 찍으면 읽어 드리고, 다음부터는 이름만 넣어도 나옵니다. 지금 바로 기록만 하셔도 됩니다.`,
            product_name: q,
            maker: null,
            category: "기타",
            ingredient: null,
            moa_code: null,
            summary: null,
            uses: [],
            my_use_index: null,
          },
          []
        );
        return;
      }
      if (list.length === 1) {
        showProduct(list[0], []);
      } else {
        setCandidates(list);
        setLabelFiles([]);
        setMode("pick");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "제품을 찾지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  // ───── 말로 제품 이름 넣기 ─────
  function startVoice() {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Rec) {
      setError("이 휴대폰 브라우저는 말로 넣기가 안 됩니다. 이름을 글자로 넣어 주세요.");
      return;
    }
    try {
      const rec = new Rec();
      rec.lang = "ko-KR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const said = (e.results[0][0].transcript || "").replace(/[.?!]/g, "").trim();
        setNameQ(said);
        if (said) void searchName(said);
      };
      rec.onerror = () => {
        setListening(false);
        setError("말소리를 듣지 못했습니다. 마이크 사용을 허용했는지 확인하고 다시 눌러 주세요.");
      };
      rec.onend = () => setListening(false);
      setError("");
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError("말로 넣기를 시작하지 못했습니다. 이름을 글자로 넣어 주세요.");
    }
  }

  /** skipOfficial: 공식 자료에 사용량이 없어 뒷면 표를 직접 읽을 때 */
  // ───── 작물 사진 → 진단 → 등록 약 처방 ─────
  async function runDiagnose(files: File[]) {
    if (files.length === 0 || !cur) return;
    setLoading(true);
    setError("");
    setDiag(null);
    setDiagSaved(false);
    try {
      const form = new FormData();
      let total = 0;
      let first: File | null = null;
      for (const f of files.slice(0, 3)) {
        const prepared = await prepareImageForUpload(f);
        total += prepared.file.size;
        if (!first) first = prepared.file;
        form.append("images", prepared.file, prepared.file.name || "crop.jpg");
      }
      if (total > SERVER_LIMIT) throw new Error("사진 용량이 너무 큽니다. '사진 찍기'로 다시 찍어 주세요.");
      form.append("crop", cur.crop);
      form.append("farmType", cur.type ?? "");
      form.append("region", cur.region ?? "");
      setDiagThumb((await safeThumb(first ?? files[0], 640, 0.65)) ?? "");
      const res = await fetch("/api/v2/diagnose", { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      if (!data) throw new Error(`서버가 응답하지 못했습니다. 잠시 뒤 다시 해 주세요. (코드: HTTP ${res.status})`);
      if (!data.ok) {
        throw new Error(`${data.error || "진단하지 못했습니다."}${data.code ? ` (코드: ${data.code})` : ""}`);
      }
      setOfficialSource(data.source ?? "");
      setDiag(data.diagnosis as Diagnosis);
      setMode("diag");
    } catch (e) {
      setError(e instanceof Error ? e.message : "진단하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  /** 처방 목록에서 약을 누르면 그 약의 전체 사용법을 불러와 내 통·평수로 계산한다 */
  async function openRx(p: Label, target: string) {
    if (!cur) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v2/product?q=${encodeURIComponent(p.product_name ?? "")}&crop=${encodeURIComponent(cur.crop)}`);
      const data = await res.json().catch(() => null);
      const list: Label[] = Array.isArray(data?.products) ? data.products : [];
      const same = list.find((x) => x.product_name === p.product_name && x.variant === p.variant);
      showProduct(same ?? p, [], target);
    } catch {
      showProduct(p, [], target);
    } finally {
      setLoading(false);
    }
  }

  /** 진단 결과를 사진과 함께 일지에 남긴다 */
  async function saveDiag() {
    if (!cur || !diag) return;
    const top = diag.causes[0];
    const entry: Entry = {
      id: newId(),
      createdAt: Date.now(),
      date: today(),
      kind: "diag",
      field: cur.name,
      crop: cur.crop,
      thumb: diagThumb || undefined,
      target: top?.name ?? null,
      memo: diag.causes.map((c) => `${c.name} ${c.confidence}%`).join(", ") || undefined,
      area: cur.area ?? null,
      region: cur.region,
      mode: curMode,
      farmType: cur.type,
    };
    await putEntry(entry);
    setEntries(await getEntries());
    setDiagSaved(true);
    shareEntry(entry, cur);
  }

  async function readLabel(files: File[], skipOfficial = false) {
    if (files.length === 0 || !cur) return;
    setLoading(true);
    setError("");
    try {
      // 갤럭시 고화소·HEIC 사진도 받도록 운영 진단과 같은 방식으로 정리해서 보낸다
      const form = new FormData();
      let total = 0;
      let firstPrepared: File | null = null;
      for (const f of files.slice(0, 2)) {
        const prepared = await prepareImageForUpload(f);
        total += prepared.file.size;
        if (!firstPrepared) firstPrepared = prepared.file;
        form.append("images", prepared.file, prepared.file.name || "label.jpg");
      }
      if (total > SERVER_LIMIT) {
        throw new Error("사진 용량이 너무 큽니다. '사진 찍기'로 다시 찍어 주세요.");
      }
      form.append("crop", cur.crop);
      form.append("farmType", cur.type ?? "");
      setThumb((await safeThumb(firstPrepared ?? files[0], 480, 0.6)) ?? "");
      const res = await fetch("/api/v2/label", { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      if (!data) throw new Error(`서버가 응답하지 못했습니다. 잠시 뒤 다시 해 주세요. (코드: HTTP ${res.status})`);
      if (!data.ok) {
        throw new Error(
          `${data.error || "라벨을 읽지 못했습니다."}${data.code ? ` (코드: ${data.code})` : ""}${data.detail ? ` [${data.detail}]` : ""}`
        );
      }
      const raw = data.label as Label;
      // 상표 이름이 공식 등록 자료에 있으면 그 사용법을 쓴다 (앞면 한 장으로 끝)
      const off = skipOfficial
        ? null
        : (data.official as { source?: string; products?: Label[]; picked?: number } | undefined);
      const offList = Array.isArray(off?.products) ? off.products : [];
      if (offList.length > 0) {
        setOfficialSource(off?.source ?? "");
        const picked = typeof off?.picked === "number" ? off.picked : -1;
        if (offList.length === 1 || picked >= 0) {
          showProduct(offList[picked >= 0 ? picked : 0], files);
        } else {
          setCandidates(offList);
          setLabelFiles(files.slice(0, 2));
          setMode("pick");
        }
      } else {
        showProduct(raw, files);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "라벨을 읽지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  function speak(l: Label) {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const s = l.summary;
    const text = [
      l.product_name,
      s?.where && `어디에 쓰나. ${s.where}`,
      s?.how_much && `얼마나 쓰나. ${s.how_much}`,
      s?.when && `언제 치나. ${s.when}`,
      s?.caution && `주의할 점. ${s.caution}`,
    ]
      .filter(Boolean)
      .join(". ");
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  /** 장비를 바꾸면 그 장비에 맞는 사용법 줄로 옮긴다 */
  function pickRig(i: number) {
    setRigIdx(i);
    if (!label || !cur) return;
    const picked = rigsOf(cur)[i];
    const wantDrone = picked?.sprayer === "드론";
    const next = label.uses.findIndex((u) => matchUseIndex([u], cur.crop) === 0 && !!u.drone === wantDrone);
    setUseIdx(next >= 0 ? next : -2);
    setTankL(String(picked?.tankL ?? 20));
    // 농민이 장비를 직접 골랐으면 그 통 크기로 (드론 16L은 큰 통 프리셋 밖이라 그대로 둔다)
    if (picked && !wantDrone && cur.name && curMode === "농사") {
      setTankPref(picked.tankL);
      writeTankPref(cur.name, picked.tankL);
    }
    setWaterAdj(1);
    setUsedWater("");
  }

  /** 통 크기 단추(20L·500L·1,000L·2,000L)를 누르면 바로 바뀌고, 밭마다 기억한다 */
  function pickTank(liters: number) {
    setTankPref(liters);
    if (cur?.name) writeTankPref(cur.name, liters);
  }

  // ───── 내 밭 기준 계산 ─────
  const chosenUse = label && useIdx >= 0 ? label.uses[useIdx] : null;
  const fertNoun = label?.category === "비료" || label?.category === "영양제" ? label.category : "약";
  const offLabel = !!label && label.uses.length > 0 && useIdx === -2;
  const official = label?.source === "official";
  const missing = official ? NOT_IN_DATA : NOT_ON_LABEL;
  // 내 작물에는 등록되지 않았지만 다른 작물에 쓰는 법은 알려 준다 (대표님 지시 2026-12-09).
  // 유기농업자재는 공식 자료에 시험 작물만 올라 있어 '치면 안 된다'고 하지 않는다.
  const notForMyCrop = offLabel && label?.category !== "유기농업자재";
  const otherCrops = offLabel && label ? Array.from(new Set(label.uses.filter((u) => !u.drone && u.crop).map((u) => u.crop as string))) : [];
  const nearCrops = offLabel && label && cur ? similarCrops(label.uses.map((u) => u.crop ?? ""), cur.crop) : [];
  const otherRows = offLabel && label && otherCrop ? label.uses.filter((u) => !u.drone && u.crop === otherCrop) : [];
  const rigs = cur ? rigsOf(cur) : [];
  const rig = rigs[rigIdx] ?? rigs[0] ?? null;
  // 내 작물에 등록된 줄이 여러 개면(병해충별) 골라서 본다
  const myUsesAll =
    label && cur
      ? label.uses
          .map((u, i) => ({ u, i }))
          .filter(({ u }) => matchUseIndex([u], cur.crop) === 0)
      : [];
  // 드론 줄과 분무기 줄은 희석배수·살포량 체계가 달라 섞어 보여 주지 않는다
  const onDrone = rig?.sprayer === "드론";
  const myUses = myUsesAll.filter(({ u }) => !!u.drone === onDrone);
  const droneRows = myUsesAll.filter(({ u }) => u.drone).length;
  // 최근에 기록한 제품 (다시 찾기 쉽게)
  const recentProducts = Array.from(
    new Set(entries.filter((e) => e.kind === "spray" && e.product && e.product !== "이름 모름").map((e) => e.product as string))
  ).slice(0, 6);
  // 내 통·내 평수에 맞춘 답 (희석배수는 자료 숫자 그대로, 물량만 여기서 정한다)
  // 큰 통 고르기(20L·500L·1,000L·2,000L)는 농사 밭의 희석배수 계산에서만 쓴다 (침지·면적당·드론·텃밭·베란다는 그대로)
  const isDilutionTank =
    curMode === "농사" &&
    !!chosenUse &&
    !!chosenUse.dilution_x &&
    chosenUse.dilution_x > 0 &&
    !chosenUse.drone &&
    rig?.sprayer !== "드론";
  // 밭 전체에 드는 물(희석액) 양 — 통 크기와 상관없이 같은 숫자다
  const previewWater =
    isDilutionTank && chosenUse && cur && label
      ? sprayPlan(chosenUse, {
          areaPyeong: cur.area,
          sprayer: rig?.sprayer,
          tankL: 20,
          waterPer10a: cur.waterPer10a,
          crop: cur.crop,
          product: label.product_name ?? undefined,
          adjust: waterAdj,
        }).waterL
      : null;
  // 고른 통이 없으면 밭 전체 물량으로 알맞은 통을 고른다 (1500L↑ 1,000L · 400L↑ 500L · 그 밖 20L)
  const autoTankL = smartTankL(previewWater);
  const activeTankL = isDilutionTank ? tankPref ?? autoTankL : Number(tankL) || rig?.tankL;
  const plan = chosenUse
    ? sprayPlan(chosenUse, {
        areaPyeong: cur?.area,
        sprayer: rig?.sprayer,
        tankL: activeTankL,
        waterPer10a: cur?.waterPer10a,
        crop: cur?.crop,
        product: label?.product_name ?? undefined,
        adjust: waterAdj,
        powder: label?.powder,
      })
    : null;
  const dose = plan?.lines ?? [];
  // 농약 혼용 여부 — 공시·제조사 자료·촬영 라벨에 적힌 글자만으로 (없으면 "확인 전")
  const mix = label
    ? checkMix({
        caution: label.summary?.caution,
        note: label.note,
        mix: label.mix,
        timings: chosenUse ? [chosenUse.timing] : label.uses.slice(0, 6).map((u) => u.timing),
        sourceLabel:
          label.source_label ?? (official ? `공식 등록 자료${officialSource ? ` (${officialSource})` : ""}` : "촬영한 라벨 사진"),
      })
    : null;
  const canAdjustWater = !!plan && plan.basis.includes("일반 기준");
  const rotation =
    label && cur ? rotationWarning(entries, cur.name, label.category, label.moa_code) : null;
  const usedCount =
    label?.product_name && cur ? sprayCount(entries, cur.name, label.product_name) : 0;
  const overCount =
    !!chosenUse && typeof chosenUse.max_count === "number" && usedCount >= chosenUse.max_count;
  const indoorNote =
    curMode === "베란다"
      ? "🪴 베란다에서는 창문을 열어 환기하고, 아이와 반려동물이 닿지 않게 하세요."
      : cur?.type === "시설하우스" || cur?.type === "스마트팜"
        ? `🏠 ${cur.type}에서는 마스크와 보호구를 쓰고, 뿌린 뒤 충분히 환기한 다음 들어가세요.`
        : "";
  const weatherCard = advice.length > 0 && cur && (
    <>
      <WeatherStrip
        days={weather}
        covered={cur.type === "시설하우스" || cur.type === "스마트팜"}
        region={cur.region}
        source={weatherSource}
      />
      <div style={srOnly}>
        {cur.region} 날씨와 약 치기. {advice.join(" ")}
      </div>
    </>
  );

  const needBackGuide = label
    ? official
      ? offLabel || (!!chosenUse && dose.length === 0)
      : Boolean(label.need_more) || label.uses.length === 0 || offLabel || (label.uses.length > 0 && !chosenUse && myUsesAll.length === 0)
    : false;

  async function saveSpray() {
    if (!label || !cur) return;
    const date = today();
    const entry: Entry = {
      id: newId(),
      createdAt: Date.now(),
      date,
      kind: "spray",
      field: cur.name,
      crop: cur.crop,
      thumb,
      memo: memo.trim() || undefined,
      product: label.product_name ?? "이름 모름",
      category: label.category,
      moa: label.moa_code,
      ingredient: label.ingredient,
      target: chosenUse?.target ?? null,
      amount: amount.trim() || (Number(usedWater) > 0 ? `물 ${usedWater}L` : undefined),
      phiDays: chosenUse?.phi_days ?? null,
      maxCount: chosenUse?.max_count ?? null,
      nextDate: nextDays > 0 ? addDays(date, nextDays) : null,
      // 앱이 계산한 약량·물량·통수를 그대로 남긴다 ("얼마나 쳤는지"가 자료로 남는 자리)
      dose: plan?.viz?.total || undefined,
      waterL: plan?.waterL ?? null,
      tankL: plan?.viz?.tankL && plan.viz.tankL > 0 ? plan.viz.tankL : null,
      tanks: plan?.viz && plan.viz.tanks > 0 ? Math.round(plan.viz.tanks * 100) / 100 : null,
      dilution: chosenUse?.dilution ?? null,
      area: cur.area ?? null,
      region: cur.region,
      mode: curMode,
      farmType: cur.type,
    };
    await putEntry(entry);
    // 실제로 쓴 물량을 이 밭의 기준으로 기억한다 (다음 계산부터 반영)
    const used = Number(usedWater);
    if (used > 0 && cur.area && cur.area > 0 && rig?.sprayer !== "드론") {
      const per10a = Math.round((used / (cur.area / 302.5)) * 10) / 10;
      const next = fields.map((f) => (f.name === cur.name ? { ...f, waterPer10a: per10a } : f));
      setFields(next);
      saveFields(next);
    }
    setEntries(await getEntries());
    setSaved(entry);
    setMode("saved");
    shareEntry(entry, cur);
    if (entry.nextDate) {
      setPushState("pending");
      const rot = entry.moa && (entry.category === "살충제" || entry.category === "살균제") ? ` 지난번 ${entry.moa} 계통이니 다른 계통으로.` : "";
      const verb = entry.category === "비료" || entry.category === "영양제" ? "줄" : "칠";
      void scheduleReminder({
        id: entry.id,
        date: entry.nextDate,
        title: `${entry.field} — 오늘 ${verb} 날이에요`,
        body: `지난번 ${niceDate(entry.date)} ${entry.product ?? ""}.${rot}`,
      }).then(setPushState);
    }
  }

  async function savePhoto(kind: "growth" | "work", file: File | null) {
    if (!cur) return;
    if (kind === "work" && !work) {
      setError("어떤 일을 했는지 골라 주세요.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const entry: Entry = {
        id: newId(),
        createdAt: Date.now(),
        date: today(),
        kind,
        field: cur.name,
        crop: cur.crop,
        thumb: file ? await safeThumb(file, 640, 0.65) : undefined,
        memo: memo.trim() || undefined,
        work: kind === "work" ? work : undefined,
        area: cur.area ?? null,
        region: cur.region,
        mode: curMode,
        farmType: cur.type,
      };
      await putEntry(entry);
      setEntries(await getEntries());
      setSaved(entry);
      setMode("saved");
      shareEntry(entry, cur);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function removeEntry(id: string) {
    await deleteEntry(id);
    setEntries(await getEntries());
  }

  function downloadCsv() {
    const blob = new Blob([toCsv(entries)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `농사일지_${today()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const curCard = cur && (
    <div style={{ ...S.card, background: "#ecfdf5" }}>
      <b>{cur.name}</b> · {fieldLine(cur)}
    </div>
  );

  // 비농약 농자재 추천 (환경·생리장해·영양결핍 원인) — 새 응답(materialRx)과 옛 응답(material_rx) 둘 다 읽는다
  const diagMaterial: MaterialRx[] = diag?.materialRx ?? diag?.material_rx ?? [];
  const diagNotices = diag?.material_notices ?? [];
  // 약·영양제 사용법 화면: 찾은 제품이 자사몰에서 파는 22종 중 하나면 그 자리에서 '바로 구매'로 보낸다
  const shopProduct = label ? shopProductFor(label.product_name) : null;

  return (
    <main className="pd2" style={S.wrap}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {mode !== "home" && fields.length > 0 && (
          <button
            onClick={goHome}
            style={{ ...S.subBtn, width: "auto", minHeight: 44, marginTop: 0, padding: "0 14px" }}
          >
            ← 처음
          </button>
        )}
        <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0, display: "flex", alignItems: "center", gap: 6, color: GREEN }}>
          <Icon name="sprout" size={26} />
          포토닥터
        </h1>
      </div>

      {/* 알림은 화면 어디를 보고 있어도 보이게 고정해서 띄운다 */}
      {error && (
        <div
          role="alert"
          style={{
            ...S.warn,
            position: "fixed",
            top: 8,
            left: 8,
            right: 8,
            zIndex: 60,
            marginTop: 0,
            boxShadow: "0 6px 24px rgba(0,0,0,0.25)",
          }}
        >
          ⚠️ {error}
          <button
            onClick={() => setError("")}
            style={{ ...S.subBtn, minHeight: 44, marginTop: 8 }}
          >
            확인
          </button>
        </div>
      )}
      {loading && (
        <div
          role="status"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgba(0,0,0,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div style={{ ...S.card, textAlign: "center", fontSize: 22, fontWeight: 900, marginTop: 0 }}>
            ⏳ 사진을 읽고 있습니다
            <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>10~30초쯤 걸립니다. 화면을 닫지 마세요.</div>
          </div>
        </div>
      )}

      {/* ───────── 밭 등록 (처음 한 번) ───────── */}
      {ready && (mode === "field" || fields.length === 0) && (
        <>
          {fields.length === 0 && (
            <AccountCard
              loginOnly
              fields={fields}
              onFields={(next) => {
                setFields(next);
                saveFields(next);
                if (next[0]) {
                  setCurName(next[0].name);
                  setCurrentField(next[0].name);
                }
              }}
            />
          )}
          <div style={S.card}>
            <b>먼저 어디서 키우는지 알려 주세요</b>
            <div style={{ fontSize: 16, color: "#555" }}>
              작물·넓이·지역을 알아야 라벨에서 내 작물 사용법을 찾고, 필요한 약량과 날씨에 맞는 때를 알려 드립니다. 한 번만 적으면 됩니다.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            {FARM_MODES.map((m) => (
              <button
                key={m.mode}
                onClick={() => {
                  setFMode(m.mode);
                  // 밭 종류가 바뀌면 그에 맞는 통으로 기본값을 바꾼다
                  if (m.mode !== fMode) {
                    const o = tankOptions(m.mode)[0];
                    setFRigs([{ sprayer: o.sprayer, tankL: o.liters }]);
                  }
                }}
                style={{ ...chip(fMode === m.mode), flex: 1, borderRadius: 16, padding: "10px 4px" }}
              >
                <div style={{ fontSize: 26 }}>{m.icon}</div>
                {m.mode}
                <div style={{ fontSize: 13, fontWeight: 600, color: "#555" }}>{m.desc}</div>
              </button>
            ))}
          </div>
          <label style={S.label}>{fMode === "베란다" ? "이름" : "밭 이름"}</label>
          <input
            style={S.input}
            data-testid="f-name"
            placeholder={fMode === "베란다" ? "예: 거실 베란다" : fMode === "텃밭" ? "예: 주말농장" : "예: 집 앞 고추밭"}
            value={fName}
            onChange={(e) => setFName(e.target.value)}
          />
          <label style={S.label}>{fMode === "베란다" ? "식물·작물" : "작물"}</label>
          <input
            style={S.input}
            data-testid="f-crop"
            placeholder={fMode === "베란다" ? "예: 방울토마토, 몬스테라" : "예: 고추"}
            value={fCrop}
            onChange={(e) => setFCrop(e.target.value)}
          />
          {fMode === "베란다" ? (
            <>
              <label style={S.label}>화분 개수</label>
              <input
                style={S.input}
                data-testid="f-pots"
                inputMode="numeric"
                placeholder="예: 5"
                value={fPots}
                onChange={(e) => setFPots(e.target.value.replace(/[^0-9]/g, ""))}
              />
            </>
          ) : (
            <>
              <label style={S.label}>면적 (평)</label>
              <input
                style={S.input}
                data-testid="f-area"
                inputMode="numeric"
                placeholder={fMode === "텃밭" ? "예: 5" : "예: 300"}
                value={fArea}
                onChange={(e) => setFArea(e.target.value.replace(/[^0-9.]/g, ""))}
              />
            </>
          )}
          {fMode === "농사" && (
            <>
              <label style={S.label}>재배 방식</label>
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                {FARM_TYPES.map((t) => (
                  <button key={t} onClick={() => setFType(t)} style={{ ...chip(fType === t), flex: 1 }}>
                    {t}
                  </button>
                ))}
              </div>
            </>
          )}
          <label style={S.label}>약 칠 때 쓰는 통 (쓰는 것을 다 고르세요)</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {tankOptions(fMode).map((o) => {
              const on = fRigs.some((r) => r.sprayer === o.sprayer && r.tankL === o.liters);
              return (
                <button
                  key={o.label}
                  data-testid={`tank-${o.sprayer}-${o.liters}`}
                  onClick={() =>
                    setFRigs((prev) =>
                      on
                        ? prev.filter((r) => !(r.sprayer === o.sprayer && r.tankL === o.liters))
                        : [...prev, { sprayer: o.sprayer, tankL: o.liters }]
                    )
                  }
                  style={chip(on)}
                >
                  {o.sprayer === "드론" ? "🚁 " : ""}
                  {o.label}
                </button>
              );
            })}
          </div>
          {fRigs.length === 0 && <div style={{ ...S.warn, marginTop: 8 }}>약통을 적어도 하나 고르세요.</div>}
          {fRigs.map((r, i) => (
            <div key={`${r.sprayer}-${i}`} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
              <span style={{ fontWeight: 800, minWidth: 92 }}>
                {r.sprayer === "드론" ? "🚁 드론" : r.sprayer === "동력" ? "동력분무기" : r.sprayer === "등짐" ? "등짐 분무기" : "분무기"}
              </span>
              <input
                style={{ ...S.input, flex: 1, marginTop: 0 }}
                data-testid={i === 0 ? "f-tank" : `f-tank-${i}`}
                inputMode="decimal"
                value={String(r.tankL)}
                onChange={(e) => {
                  const v = Number(e.target.value.replace(/[^0-9.]/g, "")) || 0;
                  setFRigs((prev) => prev.map((x, j) => (j === i ? { ...x, tankL: v } : x)));
                }}
              />
              <span style={{ fontWeight: 800 }}>리터</span>
              <button data-testid={`rig-del-${i}`} onClick={() => setFRigs((prev) => prev.filter((_, j) => j !== i))} style={{ ...chip(false), padding: "0 12px" }}>
                ✕
              </button>
            </div>
          ))}
          <div style={{ fontSize: 14, color: "#666", marginTop: 4 }}>크기가 다르면 숫자를 고치세요. 드론과 분무기를 함께 쓰면 둘 다 고르세요.</div>
          {fMode !== "베란다" && (
            <>
              <label style={S.label}>지역 (시·군)</label>
              {fRegion ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
                  <span style={chip(true)}>📍 {fRegion.name}</span>
                  <button onClick={() => setFRegion(null)} style={chip(false)}>
                    바꾸기
                  </button>
                </div>
              ) : (
                <>
                  <input
                    style={S.input}
                    data-testid="f-region"
                    placeholder="예: 홍성, 경주, 제주"
                    value={regionQ}
                    onChange={(e) => setRegionQ(e.target.value)}
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                    {searchRegions(regionQ).map((r) => (
                      <button key={r.name} onClick={() => setFRegion(r)} style={chip(false)}>
                        {r.name}
                      </button>
                    ))}
                    <button onClick={locateMe} disabled={locating} style={chip(false)}>
                      {locating ? "위치 찾는 중…" : "📍 지금 있는 곳으로"}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          <button style={S.bigBtn} onClick={saveField}>
            💾 저장
          </button>
        </>
      )}

      {/* ───────── 처음 화면 ───────── */}
      {ready && mode === "home" && fields.length > 0 && (
        <>
          <div style={{ ...S.card, background: GREEN, color: "#fff", boxShadow: "none" }}>
            <div style={srOnly}>지금 기록할 곳</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {fields.map((f) => (
                <button
                  key={f.name}
                  onClick={() => chooseField(f.name)}
                  style={{
                    ...chip(false),
                    border: "2px solid rgba(255,255,255,.55)",
                    background: curName === f.name ? "#fff" : "transparent",
                    color: curName === f.name ? GREEN : "#fff",
                  }}
                >
                  <span aria-hidden="true" style={{ marginRight: 4 }}>{cropEmoji(f.crop)}</span>
                  {f.name}
                </button>
              ))}
              <button onClick={() => openFieldForm()} style={{ ...chip(false), border: "2px dashed rgba(255,255,255,.55)", background: "transparent", color: "#fff" }}>
                ＋ 추가
              </button>
            </div>
            {cur && (
              <>
                <div style={srOnly}>{fieldLine(cur)}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 12, alignItems: "center", fontWeight: 800 }} aria-hidden="true">
                  <span style={{ fontSize: 26, fontWeight: 900 }}>
                    <span style={{ marginRight: 4 }}>{cropEmoji(cur.crop)}</span>
                    {cur.crop}
                  </span>
                  {cur.area ? (
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Icon name="field" size={20} />
                      {cur.area.toLocaleString("ko-KR")}평
                    </span>
                  ) : null}
                  {cur.pots ? <span>화분 {cur.pots}개</span> : null}
                  {rigsOf(cur).map((r, i) => (
                    <span key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Icon name={rigIcon(r.sprayer)} size={20} />
                      {r.tankL}L
                    </span>
                  ))}
                  {cur.region ? (
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Icon name="pin" size={20} />
                      {cur.region}
                    </span>
                  ) : null}
                  <button
                    onClick={() => openFieldForm(cur)}
                    style={{ border: "none", background: "rgba(255,255,255,.18)", color: "#fff", fontSize: 15, fontWeight: 800, borderRadius: 999, padding: "6px 12px", marginLeft: "auto" }}
                  >
                    고치기
                  </button>
                </div>
              </>
            )}
          </div>

          {alerts.map((a, i) => (
            <div key={i} style={{ ...(a.level === "warn" ? S.warn : S.card), display: "flex", gap: 12 }}>
              <div style={{ width: 44, height: 44, borderRadius: 22, background: a.level === "warn" ? C.alert : C.leafSoft, color: a.level === "warn" ? "#fff" : GREEN, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name={a.level === "warn" ? "bell" : "calendar"} size={24} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 900 }}>{a.title}</div>
              <div style={{ fontWeight: 500, fontSize: 16, color: C.sub }}>{a.body}</div>
              </div>
            </div>
          ))}

          {weatherCard}

          {cur && (
            <AccountCard
              fields={fields}
              onFields={(next) => {
                setFields(next);
                saveFields(next);
                if (!next.some((f) => f.name === curName) && next[0]) {
                  setCurName(next[0].name);
                  setCurrentField(next[0].name);
                }
              }}
            />
          )}

          {cur && curMode === "농사" && (
            <SatelliteCard
              key={cur.name}
              field={cur}
              onSaveSpot={(spot) => {
                const next = fields.map((f) => (f.name === cur.name ? { ...f, spot: spot ?? undefined } : f));
                setFields(next);
                saveFields(next);
              }}
              photo={<PhotoButtons testid="sat-diag" tone={C.amber} disabled={loading} onFile={(f) => void runDiagnose([f])} />}
            />
          )}

          <div style={{ ...S.card, borderLeft: `8px solid ${C.amber}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 56, height: 56, borderRadius: 18, background: C.amberSoft, color: C.amber, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name="scan" size={34} />
              </div>
              <div>
                <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.2 }}>
                  <span style={srOnly}>🩺 </span>작물이 이상해요
                </div>
                <div style={{ fontSize: 15, color: C.sub, fontWeight: 700 }}>아픈 곳을 가까이 찍으세요</div>
              </div>
            </div>
            <PhotoButtons testid="diag" tone={C.amber} disabled={loading} onFile={(f) => void runDiagnose([f])} />
          </div>

          <div style={{ ...S.card, borderLeft: `8px solid ${GREEN}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 56, height: 56, borderRadius: 18, background: C.leafSoft, color: GREEN, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name="bottle" size={34} />
              </div>
              <div>
                <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.2 }}>
                  <span style={srOnly}>💊 약·영양제 사용법</span>
                  <span aria-hidden="true">약·영양제 얼마나 타나</span>
                </div>
                <div style={{ fontSize: 15, color: C.sub, fontWeight: 700 }}>상표를 찍거나 이름을 넣으세요</div>
              </div>
            </div>
            <PhotoButtons testid="label" disabled={loading} onFile={(f) => void readLabel([f])} />
            <form
              style={{ display: "flex", gap: 8, marginTop: 10 }}
              onSubmit={(e) => {
                e.preventDefault();
                void searchName(nameQ);
              }}
            >
              <input
                data-testid="name-q"
                value={nameQ}
                onChange={(e) => setNameQ(e.target.value)}
                placeholder="제품 이름"
                enterKeyHint="search"
                style={{ ...S.input, flex: 1, minWidth: 0, marginTop: 0 }}
              />
              <button
                type="button"
                data-testid="name-voice"
                aria-label="말로 넣기"
                disabled={loading || listening}
                onClick={startVoice}
                style={{ ...chip(listening), padding: "0 14px", display: "flex", alignItems: "center" }}
              >
                <Icon name="mic" size={24} />
              </button>
              <button type="submit" data-testid="name-go" aria-label="찾기" disabled={loading} style={{ ...chip(true), padding: "0 16px", display: "flex", alignItems: "center" }}>
                <Icon name="search" size={24} />
              </button>
            </form>
            {listening && <div style={{ marginTop: 6, fontWeight: 800 }}>듣고 있어요. 제품 이름을 말해 주세요.</div>}
            {recentProducts.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }} aria-label="최근 쓴 것">
                {recentProducts.map((n) => (
                  <button key={n} style={{ ...chip(false), fontSize: 16, minHeight: 42, padding: "6px 12px" }} disabled={loading} onClick={() => void searchName(n)}>
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 12 }}>
            {(
              [
                ["sprout", "작물 사진", "🌿 작물 사진 남기기", () => { resetForm(); setMode("growth"); }],
                ["shovel", "오늘 한 일", "🚜 오늘 한 일 남기기", () => { resetForm(); setMode("work"); }],
                ["book", `일지 ${entries.length}`, `📖 내 일지 보기 (${entries.length}건)`, () => setMode("diary")],
              ] as const
            ).map(([icon, short, full, go]) => (
              <button
                key={short}
                aria-label={full}
                onClick={go}
                style={{ border: "none", background: "#fff", borderRadius: 20, padding: "16px 4px 12px", boxShadow: "0 1px 0 #d9e2d8", color: C.ink, fontSize: 16, fontWeight: 900 }}
              >
                <Icon name={icon} size={36} color={GREEN} style={{ display: "block", margin: "0 auto" }} />
                <div style={{ marginTop: 4 }}>{short}</div>
              </button>
            ))}
          </div>
          <InstallButton />
          <p style={{ fontSize: 13, color: C.sub, marginTop: 16, textAlign: "center" }}>
            일지는 이 휴대폰에 저장되고, 이름·전화번호·밭 이름을 뺀 기록(지역·작물·약·약량)만 농가 통계로 함께 보냅니다. 치기 전에 라벨을 한 번 더 확인하세요.
          </p>
        </>
      )}

      {/* ───────── 같은 이름의 제품이 여러 개일 때 고르기 ───────── */}
      {mode === "diag" && cur && diag && (
        <>
          {curCard}
          {diagThumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={diagThumb} alt="" style={{ width: "100%", maxHeight: 240, objectFit: "cover", borderRadius: 20, marginTop: 12, display: "block" }} />
          )}
          {!diag.readable && (
            <div style={{ ...S.warn, marginTop: 10 }} data-testid="diag-retake">
              {diag.retake || "사진으로는 판단하기 어렵습니다. 아픈 부분을 밝은 곳에서 가까이 다시 찍어 주세요."}
            </div>
          )}
          {diag.readable && diag.crop_seen && (
            <div style={{ ...S.card, marginTop: 10, fontSize: 18, fontWeight: 800 }} data-testid="diag-crop">
              🔎 사진 속 작물: <span style={{ color: GREEN }}>{diag.crop_seen}</span>
              {diag.crop_mismatch && (
                <div style={{ fontSize: 15, color: C.sub, fontWeight: 700, marginTop: 4 }}>
                  내 밭({cur.crop})과 달라 {diag.rx_crop ?? diag.crop_seen} 기준으로 진단·약을 찾았습니다.
                </div>
              )}
            </div>
          )}
          {diag.readable && diag.causes.length === 0 && (
            <div style={{ ...S.card, background: C.leafSoft, border: `2px solid ${GREEN}` }} data-testid="diag-healthy">
              <div style={{ fontSize: 24, fontWeight: 900, color: GREEN }}>✅ 사진에서는 병해충이 보이지 않습니다</div>
              <div style={{ marginTop: 6 }}>
                잎·줄기·열매에 병 무늬·벌레·곰팡이가 보이지 않습니다. 지금은 약을 치지 않아도 됩니다.
              </div>
              <div style={{ marginTop: 8, fontSize: 16, color: C.sub }}>
                물 주기·환기·온도부터 확인해 보시고, 며칠 뒤에도 이상해지면 문제가 보이는 부분을 밝은 곳에서 가까이 다시 찍어 주세요.
              </div>
            </div>
          )}
          {diag.readable && diag.prescription_state === "check_first" && (
            <div style={{ ...S.warn, background: C.amberSoft, border: `2px solid ${C.amber}` }} data-testid="diag-check-first">
              <div style={{ fontWeight: 900 }}>⏳ 아직 확정 전입니다 — 먼저 10초만 확인해 주세요</div>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>
                두 후보의 가능성이 비슷하거나 확신이 낮아 지금은 약·자재 추천을 접었습니다. 아래 &apos;10초 현장 확인&apos;을 해 보고 같은 자리를 다시 찍어 주세요.
              </div>
            </div>
          )}
          {diag.causes.map((c, ci) => {
            const pest = c.kind === "병해" || c.kind === "해충";
            // 지난번과 같은 계통은 아래로 (내성 방지)
            const rx = (c.rx?.products ?? [])
              .map((p) => ({ p, rot: rotationWarning(entries, cur.name, p.category, p.moa_code) }))
              .sort((a, b) => Number(!!a.rot) - Number(!!b.rot));
            return (
              <div key={`${c.name}-${ci}`} data-testid={`cause-${ci}`} style={{ ...S.card, borderLeft: `8px solid ${ci === 0 ? C.amber : C.line}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ background: ci === 0 ? C.amber : C.sub, color: "#fff", borderRadius: 8, padding: "2px 10px", fontSize: 15, fontWeight: 800 }}>
                    {ci === 0 ? "가장 의심" : `${ci + 1}순위`}
                  </span>
                  <span style={{ background: C.paper, borderRadius: 8, padding: "2px 10px", fontSize: 15, fontWeight: 800 }}>{c.kind}</span>
                </div>
                <div style={{ fontSize: ci === 0 ? 30 : 22, fontWeight: 900, lineHeight: 1.2, marginTop: 6 }}>
                  <span style={srOnly}>{ci === 0 ? "가장 의심: " : ""}</span>
                  {c.name}
                </div>
                <Meter value={c.confidence} color={ci === 0 ? C.amber : C.sub} />
                <span style={srOnly}>{c.confidence}%</span>
                {c.why && <div style={{ marginTop: 6, fontSize: 16, color: C.sub }}>{c.why}</div>}
                {c.how_to_tell && (
                  <div style={{ marginTop: 8, fontSize: 15, fontWeight: 700 }} data-testid={`how-to-tell-${ci}`}>
                    <span style={{ color: C.sub }}>구별법 · </span>
                    {c.how_to_tell}
                  </div>
                )}
                {c.field_check && (
                  <div style={{ marginTop: 4, fontSize: 15, fontWeight: 800, color: C.amber }} data-testid={`field-check-${ci}`}>
                    ⏱ 10초 확인 · {c.field_check}
                  </div>
                )}
                {pest && c.rx && rx.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontWeight: 900, color: GREEN, display: "flex", alignItems: "center", gap: 6 }}>
                      <Icon name="bottle" size={22} />
                      <span>
                        {diag.rx_crop ?? cur.crop} {c.rx.target ?? c.name}에 등록된 약{" "}
                        {c.rx.total && c.rx.total > rx.length
                          ? `${c.rx.total.toLocaleString("ko-KR")}가지 중 계통별로 ${rx.length}가지`
                          : `${rx.length}가지`}
                      </span>
                    </div>
                    <div style={{ fontSize: 14, color: C.sub }}>약을 누르면 내 통에 맞는 양이 나옵니다. 검은 딱지는 계통 — 번갈아 치세요.</div>
                    {rx.map(({ p, rot }, pi) => {
                      const u = p.my_use_index !== null ? p.uses[p.my_use_index] : undefined;
                      const dof = (p.maker ?? "").includes("도프");
                      return (
                        <button
                          key={`${p.product_name}-${p.variant}-${pi}`}
                          data-testid={`rx-${ci}-${pi}`}
                          onClick={() => void openRx(p, c.rx?.target ?? c.name)}
                          disabled={loading}
                          style={{ ...S.subBtn, textAlign: "left", fontSize: 17, marginTop: 8, padding: "10px 12px", border: `2px solid ${rot ? C.alert : dof ? GREEN : C.line}`, background: rot ? C.alertSoft : "#fff" }}
                        >
                          <div style={{ fontWeight: 900, fontSize: 19, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span>
                              {p.product_name}
                              {dof ? " 🌱도프" : ""}
                              <span style={srOnly}>{p.moa_code ? ` [${p.moa_code}]` : ""}</span>
                            </span>
                            {p.moa_code && (
                              <span aria-hidden="true" style={{ background: C.ink, color: "#fff", borderRadius: 6, padding: "1px 8px", fontSize: 14 }}>
                                {p.moa_code}
                              </span>
                            )}
                            {u?.drone && <Icon name="drone" size={20} color={C.sub} />}
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: 15, color: C.sub, fontWeight: 700, marginTop: 2 }}>
                            {u?.dilution && (
                              <span style={{ color: C.dose, display: "inline-flex", alignItems: "center", gap: 3 }}>
                                <Icon name="drop" size={15} /> {u.dilution}
                              </span>
                            )}
                            {typeof u?.phi_days === "number" && (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                <Icon name="calendar" size={15} /> 수확 {u.phi_days}일 전
                              </span>
                            )}
                            {typeof u?.max_count === "number" && (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                <Icon name="repeat" size={15} /> {u.max_count}회
                              </span>
                            )}
                          </div>
                          {rot && <div style={{ fontSize: 14, color: C.alert, fontWeight: 800 }}>지난번 친 약과 같은 계통 — 다른 약을 고르세요</div>}
                        </button>
                      );
                    })}
                  </div>
                )}
                {pest && c.rx && rx.length === 0 && (
                  <div style={{ ...S.warn, marginTop: 8 }} data-testid={`rx-none-${ci}`}>
                    {c.rx.code === "upstream" || c.rx.code === "no-key"
                      ? "지금 등록 약 자료를 불러오지 못했습니다. 잠시 뒤 다시 해 주세요."
                      : `${diag.rx_crop ?? cur.crop} ${c.name}에 등록된 약을 자료에서 찾지 못했습니다. 아무 약이나 치지 말고 농약사·농업기술센터에 확인하세요.`}
                  </div>
                )}
                {!pest && (
                  <div style={{ marginTop: 8, color: "#555" }}>
                    약보다 관리(물·비료·온도)를 먼저 바로잡을 문제로 보입니다. 아래 &quot;지금 할 일&quot;을 보세요.
                  </div>
                )}
              </div>
            );
          })}
          {diag.readable && (diag.field_checks?.length ?? 0) > 0 && (
            <div style={{ ...S.card, background: C.amberSoft, boxShadow: "none" }} data-testid="diag-field-checks">
              <div style={{ fontWeight: 900, color: C.amber, display: "flex", alignItems: "center", gap: 6 }}>
                <Icon name="question" size={22} color={C.amber} />
                <span>10초 현장 확인</span>
              </div>
              <div style={{ fontSize: 14, color: C.sub, fontWeight: 700, marginTop: 2 }}>
                사진으로 못 가리는 것은 손으로 10초면 가립니다.
              </div>
              {(diag.field_checks ?? []).map((x, i) => (
                <div key={i} style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <span style={{ width: 26, height: 26, borderRadius: 13, background: C.amber, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontWeight: 900 }}>
                    {i + 1}
                  </span>
                  <span style={{ fontWeight: 700 }}>{x}</span>
                </div>
              ))}
            </div>
          )}
          {(
            [
              ["✅ 지금 할 일", diag.now, "check", GREEN, C.leafSoft],
              ["⛔ 하지 말 것", diag.dont, "cross", C.alert, C.alertSoft],
              ["🔍 꼭 확인할 것", diag.check, "question", C.amber, C.amberSoft],
            ] as const
          ).map(([title, list, icon, tone, soft]) =>
            list.length > 0 ? (
              <div key={title} style={{ ...S.card, background: soft, boxShadow: "none" }}>
                <div style={{ fontWeight: 900, color: tone }}>{title}</div>
                {list.map((x, i) => (
                  <div key={i} style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "flex-start" }}>
                    <span style={{ width: 26, height: 26, borderRadius: 13, background: tone, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon name={icon} size={16} />
                    </span>
                    <span style={{ fontWeight: 700 }}>{x}</span>
                  </div>
                ))}
              </div>
            ) : null
          )}
          {diagMaterial.length > 0 && (
            <div style={{ ...S.card, border: `2px solid ${GREEN}` }} data-testid="material-rx">
              <div style={{ fontWeight: 900, color: GREEN, display: "flex", alignItems: "center", gap: 6, fontSize: 20 }}>
                <Icon name="sprout" size={24} color={GREEN} />
                <span>함께 참고할 농자재 (비농약 · 생육 보조)</span>
              </div>
              <div style={{ fontSize: 14, color: C.sub, fontWeight: 700, marginTop: 4 }}>
                법적 농약이 아닙니다. 포장 라벨의 성분·사용량을 꼭 확인하고 쓰세요.
              </div>
              {diagNotices.map((n, i) => (
                <div key={`${n.for_cause}-${i}`} style={{ marginTop: 8, padding: "8px 10px", borderRadius: 12, background: C.amberSoft, fontSize: 15, fontWeight: 700 }}>
                  <b>{n.for_cause}</b> · {n.notice}
                </div>
              ))}
              {diagMaterial.map((m, i) => (
                <div
                  key={`${m.name}-${i}`}
                  data-testid={`material-${i}`}
                  style={{ marginTop: 10, paddingTop: i === 0 ? 0 : 10, borderTop: i === 0 ? "none" : `1px solid ${C.line}` }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0, wordBreak: "keep-all" }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: C.sub }}>
                        {m.for_cause} · {m.type}
                      </div>
                      <div style={{ fontSize: 21, fontWeight: 900 }}>
                        {m.name} <span style={{ fontSize: 14, fontWeight: 700, color: C.sub }}>{m.maker}</span>
                      </div>
                    </div>
                    {m.image_url && (
                      <div
                        data-testid={`material-img-${i}`}
                        style={{ flexShrink: 0, width: 76, height: 76, borderRadius: 14, border: `1px solid ${C.line}`, background: "#fff", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}
                      >
                        <img src={m.image_url} alt={m.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                      </div>
                    )}
                  </div>
                  {m.ingredient && <div style={{ fontSize: 15, marginTop: 2 }}>성분: {m.ingredient}</div>}
                  {m.dilution && <div style={{ fontSize: 16, fontWeight: 800, color: C.dose, marginTop: 2 }}>희석: {m.dilution}</div>}
                  {m.usage && <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>사용법: {m.usage}</div>}
                  {m.volume_10a && <div style={{ fontSize: 14 }}>면적당: {m.volume_10a}</div>}
                  {m.caution && <div style={{ fontSize: 14, fontWeight: 700, color: C.alert, marginTop: 2 }}>주의: {m.caution}</div>}
                  <div style={{ fontSize: 13, color: C.sub, marginTop: 2 }}>출처: {m.source}</div>
                  <div style={{ fontSize: 13, color: C.sub }}>{m.legal_note ?? "영양·생육 보조 자재 (법적 농약 아님)"}</div>
                  {m.shop_url ? (
                    <a
                      href={m.shop_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`material-buy-${i}`}
                      aria-label={`${m.name} 한국농수산TV 몰에서 바로 구매`}
                      style={{ ...S.linkBtn, minHeight: 50, fontSize: 18, marginTop: 8, background: GREEN, color: "#fff", border: "none", boxShadow: "0 3px 0 #14502b" }}
                    >
                      🛒 바로 구매 →
                    </a>
                  ) : (
                    <div
                      data-testid={`material-prep-${i}`}
                      style={{ minHeight: 44, borderRadius: 14, background: C.leafSoft, color: GREEN, fontWeight: 800, fontSize: 15, marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "8px 10px" }}
                    >
                      한국농수산TV 몰 입점 준비 중 · 전화·문자 주문 010-8216-1253
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <button style={S.bigBtn} data-testid="diag-save" disabled={diagSaved} onClick={() => void saveDiag()}>
            {diagSaved ? "✔ 일지에 남겼어요" : "📒 이 진단을 일지에 남기기"}
          </button>
          <PhotoButtons testid="diag-again" tone={C.amber} disabled={loading} onFile={(f) => void runDiagnose([f])} />
          <a
            href={kafNewsUrl(cur.crop, diag.causes[0]?.name)}
            target="_blank"
            rel="noreferrer"
            data-testid="kaf-news"
            style={{ ...S.subBtn, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", textDecoration: "none", color: GREEN, border: `2px solid ${GREEN}` }}
          >
            📰 이 병해 KAF뉴스 최신 대응법 &amp; 합법 영양제 보기
          </a>
          <p style={{ fontSize: 13, color: C.sub, marginTop: 12 }}>
            사진 진단은 참고용입니다. 약은 {officialSource || "공식 등록 자료"}와 제조사 자료에 등록된 것만 보여 드립니다. 애매하면 농업기술센터에 물어보세요.
          </p>
        </>
      )}

      {mode === "pick" && cur && (
        <>
          {curCard}
          <div style={S.card}>
            <div style={{ fontSize: 20, fontWeight: 900 }}>어느 제품인가요?</div>
            <div style={{ fontSize: 15, color: "#555" }}>
              이름이 같아도 제형과 회사에 따라 사용법이 다릅니다. 포장에 적힌 것과 같은 것을 눌러 주세요.
            </div>
            {candidates.map((p, i) => (
              <button
                key={`${p.product_name}-${p.variant}-${i}`}
                data-testid={`pick-${i}`}
                style={{ ...S.subBtn, textAlign: "left" }}
                onClick={() => showProduct(p, labelFiles)}
              >
                <div style={{ fontWeight: 900 }}>
                  {p.product_name}
                  {p.my_use_index !== null ? ` · ${cur.crop} 등록` : ""}
                </div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>
                  {[p.category, p.variant].filter(Boolean).join(" · ")}
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ───────── 라벨 읽은 결과 ───────── */}
      {mode === "label" && label && cur && (
        <>
          {curCard}
          {!label.readable ? (
            <div style={S.warn}>
              라벨 글씨를 읽지 못했습니다. 밝은 곳에서 제품 이름이 크게 보이게 다시 찍어 주세요.
            </div>
          ) : (
            <div style={S.card}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.15 }}>{label.product_name ?? "제품 이름을 읽지 못함"}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {label.category && <span style={{ background: GREEN, color: "#fff", borderRadius: 8, padding: "3px 10px", fontSize: 15, fontWeight: 800 }}>{label.category}</span>}
                    {label.moa_code && (
                      <span style={{ background: C.ink, color: "#fff", borderRadius: 8, padding: "3px 10px", fontSize: 15, fontWeight: 800 }}>
                        <span style={srOnly}>계통(작용기작 표시기호): </span>
                        <span aria-hidden="true">계통 </span>
                        {label.moa_code}
                      </span>
                    )}
                  </div>
                </div>
                <button aria-label="🔊 읽어 주기" onClick={() => speak(label)} style={{ ...chip(false), width: 52, height: 52, padding: 0, fontSize: 24 }}>
                  🔊
                </button>
              </div>
              <div style={{ color: C.sub, fontSize: 15, marginTop: 8 }}>{[label.maker, label.ingredient].filter(Boolean).join(" · ")}</div>
              {official && (
                <div data-testid="official-badge" style={{ marginTop: 8, fontSize: 14, fontWeight: 800, color: GREEN, display: "flex", alignItems: "center", gap: 4 }}>
                  <Icon name="check" size={18} />
                  <span>
                    <span style={srOnly}>✔ </span>
                    {label.source_label ?? `공식 등록 자료${officialSource ? ` (${officialSource})` : ""}`}
                  </span>
                </div>
              )}
              {(
                [
                  ["field", "어디에 쓰나", label.summary?.where],
                  ["drop", "얼마나 쓰나", label.summary?.how_much],
                  ["calendar", "언제 치나", label.summary?.when],
                ] as const
              ).map(([icon, k, v]) => (
                <div key={k} style={{ display: "flex", gap: 10, marginTop: 12, alignItems: "flex-start" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 12, background: C.leafSoft, color: GREEN, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon name={icon} size={22} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={srOnly}>{k}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: v ? C.ink : "#888" }}>
                      {v ?? (notForMyCrop && cur && k !== "어디에 쓰나" ? `${cur.crop}에는 등록되지 않음 (아래 다른 작물 사용법 참고)` : missing)}
                    </div>
                  </div>
                </div>
              ))}
              <div style={{ background: C.amberSoft, borderRadius: 14, padding: "10px 12px", marginTop: 12 }}>
                <div style={{ fontWeight: 900, color: C.amber, fontSize: 15 }}>주의할 점</div>
                <div style={{ fontSize: 16, color: label.summary?.caution ? C.ink : "#888" }}>{label.summary?.caution ?? missing}</div>
              </div>
              {/* 자사몰 22종이면 사용법·희석배수 요약 바로 아래(모바일 첫 화면 안)에 바로 구매 */}
              {shopProduct && !notForMyCrop && (
                <div
                  data-testid="label-buy-top"
                  style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.line}` }}
                >
                  <div
                    data-testid="label-buy-top-img"
                    style={{ flexShrink: 0, width: 64, height: 64, borderRadius: 12, border: `1px solid ${C.line}`, background: "#fff", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    {shopProduct.image && (
                      <img src={shopProduct.image} alt={shopProduct.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: C.sub }}>한국농수산TV 몰</div>
                    {shopProduct.price_text && (
                      <div data-testid="label-buy-top-price" style={{ fontSize: 22, fontWeight: 900, color: GREEN, lineHeight: 1.2 }}>
                        {shopProduct.price_text}
                      </div>
                    )}
                  </div>
                  <a
                    href={shopProduct.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="label-buy-top-link"
                    aria-label={`${shopProduct.name} 한국농수산TV 몰에서 바로 구매`}
                    style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 52, padding: "0 14px", borderRadius: 14, background: GREEN, color: "#fff", fontSize: 19, fontWeight: 900, textDecoration: "none", whiteSpace: "nowrap", boxShadow: "0 3px 0 #14502b" }}
                  >
                  바로 구매 →
                  </a>
                </div>
              )}
              {!chosenUse && mix && <MixBox mix={mix} />}
            </div>
          )}

          {chosenUse && (
            <div style={{ ...S.card, border: `2px solid ${GREEN}` }}>
              <div style={{ fontWeight: 900, fontSize: 20, display: "flex", alignItems: "center", gap: 8 }}>
                <Icon name={rigIcon(rig?.sprayer)} size={26} color={GREEN} />
                <span>
                  내 {cur.crop} 기준{chosenUse.target ? ` · ${chosenUse.target}` : ""}
                  {rig ? ` · ${isDilutionTank ? `${sprayerLabel(rig.sprayer)} · ${tankLabel(activeTankL ?? rig.tankL)}` : rigLabel(rig)}` : ""}
                </span>
              </div>
              {rigs.length > 1 && (
                <div style={{ margin: "8px 0" }}>
                  <div style={{ fontSize: 15, color: "#555" }}>무엇으로 치시나요?</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                    {rigs.map((r, i) => (
                      <button key={`${r.sprayer}-${r.tankL}-${i}`} data-testid={`rig-${i}`} style={{ ...chip(rigIdx === i), display: "flex", alignItems: "center", gap: 6 }} onClick={() => pickRig(i)}>
                        <Icon name={rigIcon(r.sprayer)} size={22} />
                        {rigLabel(r)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {myUses.length > 1 && (
                <div style={{ margin: "8px 0" }}>
                  <div style={{ fontSize: 15, color: "#555" }}>
                    {label.category === "영양제" || label.category === "비료" ? "어떻게 주시나요?" : "무엇 때문에 치시나요?"}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                    {myUses.map(({ u, i }) => (
                      <button key={i} data-testid={`use-${i}`} style={chip(useIdx === i)} onClick={() => setUseIdx(i)}>
                        {u.drone ? "🚁 드론 · " : ""}
                        {u.method ? `${u.method.replace(/\(.*\)/, "")} · ` : ""}
                        {u.target ?? u.crop}
                        {u.dilution ? ` ${u.dilution}` : u.per_10a_amount !== null ? ` ${u.per_10a_amount}${u.per_10a_unit}` : ""}
                        {/* 같은 병해충이 두 줄로 올라 있을 때 구분되게 횟수·수확 전 일수를 붙인다 */}
                        {myUses.filter((m) => m.u.target === u.target).length > 1
                          ? ` (${[typeof u.max_count === "number" ? `${u.max_count}회` : "", typeof u.phi_days === "number" ? `수확 ${u.phi_days}일 전` : ""].filter(Boolean).join("·")})`
                          : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {/* 화면 읽어 주기용 글 (눈에는 아래 그림으로 보인다) */}
              <div style={srOnly}>
                <div>
                  {[
                    chosenUse.dilution && `희석 ${chosenUse.dilution}`,
                    chosenUse.timing,
                    typeof chosenUse.max_count === "number" && `${chosenUse.max_count}회 이내`,
                    typeof chosenUse.phi_days === "number" && `수확 ${chosenUse.phi_days}일 전까지`,
                  ]
                    .filter(Boolean)
                    .join(" / ") || missing}
                </div>
                {dose.map((d, i) => (
                  <div key={d} data-testid={`plan-${i}`}>
                    {i === 0 ? "🧮 " : "👉 "}
                    {d}
                  </div>
                ))}
              </div>
              {plan?.viz && plan.viz.kind !== "granule" && <TankDose noun={fertNoun} viz={plan.viz} sprayer={rig?.sprayer} />}
              {isDilutionTank && plan?.viz?.kind === "tank" && chosenUse?.dilution_x && (
                <TankPicker
                  dilution={chosenUse.dilution_x}
                  selected={plan.viz.tankL}
                  powder={label?.powder}
                  noun={fertNoun}
                  onPick={pickTank}
                />
              )}
              {plan?.viz && plan.viz.kind !== "granule" && <TankRow noun={fertNoun} viz={plan.viz} />}
              {plan?.viz?.kind === "granule" && (
                <div style={{ background: C.doseSoft, borderRadius: 14, padding: 12, marginTop: 10, display: "flex", alignItems: "center", gap: 10 }}>
                  <Icon name="field" size={30} color={C.dose} />
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: C.sub }}>{plan.viz.area.toLocaleString("ko-KR")}평에 뿌리는 양</div>
                    <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.1 }}>{plan.viz.total}</div>
                  </div>
                </div>
              )}
              {mix && <MixBox mix={mix} />}
              <SafetyTiles dilution={plan?.viz ? null : chosenUse.dilution} phiDays={chosenUse.phi_days} maxCount={chosenUse.max_count} used={usedCount} />
              {chosenUse.timing && (
                <div style={{ display: "flex", gap: 8, marginTop: 10, fontSize: 16, color: C.sub, fontWeight: 700 }} aria-hidden="true">
                  <Icon name="calendar" size={20} color={GREEN} />
                  <span>{chosenUse.timing}</span>
                </div>
              )}
              {plan?.blocked && (
                <div data-testid="plan-blocked" style={{ ...S.warn, marginTop: 8 }}>
                  {plan.blocked}
                </div>
              )}
              {!onDrone && droneRows > 0 && (
                <div data-testid="drone-available" style={{ fontSize: 15, color: GREEN, fontWeight: 800, marginTop: 8 }}>
                  🚁 이 약은 드론(무인항공) 사용법도 등록되어 있습니다
                  {rigs.some((r) => r.sprayer === "드론") ? " — 위에서 드론을 고르세요." : " — 드론을 쓰시면 밭 등록에서 드론을 추가하세요."}
                </div>
              )}
              {canAdjustWater && (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  {(
                    [
                      ["🌱 어림", 0.7],
                      ["🌿 보통", 1],
                      ["🌳 다 큼", 1.4],
                    ] as const
                  ).map(([name, v]) => (
                    <button key={name} data-testid={`water-${v}`} onClick={() => setWaterAdj(v)} style={{ ...chip(waterAdj === v), flex: 1, fontSize: 15 }}>
                      {name}
                    </button>
                  ))}
                </div>
              )}
              {plan?.basis && <div style={{ fontSize: plan.basis.includes("계산하지 않았습니다") ? 16 : 13, fontWeight: plan.basis.includes("계산하지 않았습니다") ? 800 : 400, color: plan.basis.includes("계산하지 않았습니다") ? "#8a4b00" : C.sub, marginTop: 6 }} data-testid="plan-basis">{plan.basis}</div>}
              {dose.length > 0 && (
                <div style={{ fontSize: 13, color: C.sub, marginTop: 6 }} data-testid="label-first">
                  ※ 참고용 계산입니다. 치기 전에 제품 라벨의 사용량을 꼭 확인하세요. 라벨과 다르면 라벨이 기준입니다.
                </div>
              )}
              {rigs.length === 0 && dose.length > 0 && (
                <button style={{ ...S.subBtn, fontSize: 16 }} onClick={() => openFieldForm(cur)}>
                  내 약통 크기 알려 주기 (지금은 20L로 계산)
                </button>
              )}
              {dose.length === 0 && !plan?.blocked && (
                <div style={{ color: "#888" }}>
                  {official ? "자료에" : "라벨에"} 희석배수·사용량 숫자가 없어 약량은 계산하지 않았습니다.
                </div>
              )}
            </div>
          )}
          {label.readable && shopProduct && !notForMyCrop && (
            <div style={{ ...S.card, border: `2px solid ${GREEN}` }} data-testid="label-buy">
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {shopProduct.image && (
                  <div
                    data-testid="label-buy-img"
                    style={{ flexShrink: 0, width: 84, height: 84, borderRadius: 14, border: `1px solid ${C.line}`, background: "#fff", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    <img src={shopProduct.image} alt={shopProduct.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0, wordBreak: "keep-all" }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: C.sub }}>이 제품은 한국농수산TV 몰에서 팝니다</div>
                  <div style={{ fontSize: 21, fontWeight: 900, lineHeight: 1.25 }}>{shopProduct.name}</div>
                  {shopProduct.price_text && (
                    <div style={{ fontSize: 23, fontWeight: 900, color: GREEN }} data-testid="label-buy-price">
                      {shopProduct.price_text}
                    </div>
                  )}
                </div>
              </div>
              <a
                href={shopProduct.url}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="label-buy-link"
                aria-label={`${shopProduct.name} 한국농수산TV 몰에서 바로 구매`}
                style={{ ...S.linkBtn, minHeight: 56, fontSize: 20, marginTop: 10, background: GREEN, color: "#fff", border: "none", boxShadow: "0 3px 0 #14502b", fontWeight: 900 }}
              >
              <span aria-hidden="true">🛒 </span>바로 구매 →
              </a>
              <div style={{ fontSize: 13, color: C.sub, marginTop: 6 }}>가격·배송비는 바뀔 수 있으니 몰 상품 페이지에서 확인하세요.</div>
            </div>
          )}
          {offLabel && !notForMyCrop && (
            <div style={S.warn}>
              {`공식 자료에는 이 자재의 시험 작물(${Array.from(new Set(label.uses.map((u) => u.crop))).slice(0, 4).join(", ")})만 올라 있습니다. ${cur.crop}에 쓰는 양과 방법은 라벨 뒷면을 확인하세요.`}
            </div>
          )}
          {notForMyCrop && (
            <>
              <div style={S.warn} data-testid="not-my-crop">
                <div style={{ fontSize: 21, fontWeight: 900 }}>⛔ {cur.crop}에는 치면 안 됩니다</div>
                <div style={{ marginTop: 4 }}>
                  이 약은 {cur.crop}에 등록되지 않았습니다. 등록되지 않은 작물에 치면 수확물 잔류농약 검사에서 부적합이 나올 수 있습니다.
                </div>
                {nearCrops.length > 0 && (
                  <div style={{ marginTop: 6, fontSize: 16, fontWeight: 800 }} data-testid="near-crops">
                    이름이 비슷한 등록 작물: {nearCrops.slice(0, 6).join(", ")}. 서로 다른 작물입니다. 내 작물이 이 가운데 하나라면 밭 정보에서 작물 이름을 그대로 고쳐 주세요.
                  </div>
                )}
                <div style={{ marginTop: 4, fontSize: 15, fontWeight: 600 }}>
                  {official
                    ? `공식 등록 자료 기준입니다. 라벨 뒷면 적용 작물에 ${cur.crop}이(가) 적혀 있으면 라벨을 따르세요.`
                    : `찍은 라벨의 사용 표에 ${cur.crop}이(가) 없습니다. 표가 잘렸으면 뒷면을 한 장 더 찍어 주세요.`}
                </div>
              </div>
              {otherCrops.length > 0 && (
                <div style={S.card} data-testid="other-crops">
                  <b style={{ fontSize: 19 }}>다른 작물에는 이렇게 씁니다</b>
                  <div style={{ fontSize: 15, color: "#555" }}>참고용입니다. 작물을 누르면 그 작물의 사용법이 나옵니다.</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                    {(otherMore ? otherCrops : otherCrops.slice(0, 10)).map((c) => (
                      <button key={c} style={chip(otherCrop === c)} onClick={() => setOtherCrop(otherCrop === c ? "" : c)}>
                        {c}
                      </button>
                    ))}
                    {!otherMore && otherCrops.length > 10 && (
                      <button style={chip(false)} onClick={() => setOtherMore(true)}>
                        더 보기 ({otherCrops.length - 10})
                      </button>
                    )}
                  </div>
                  {otherRows.length > 0 && (
                    <div style={{ marginTop: 10 }} data-testid="other-rows">
                      <div style={{ fontWeight: 900, color: C.amber }}>
                        {otherCrop}에 칠 때 ({cur.crop} 아님)
                      </div>
                      {otherRows.slice(0, 8).map((u, i) => {
                        const per = sprayPlan(u, { sprayer: rig?.sprayer === "드론" ? undefined : rig?.sprayer, tankL: rig?.sprayer === "드론" ? 20 : rig?.tankL, product: label.product_name ?? undefined }).lines[0];
                        return (
                          <div key={i} style={{ borderTop: "1px solid #e5e7eb", padding: "8px 0", fontSize: 17 }}>
                            <b>{u.target ?? "대상 병해충 표시 없음"}</b>
                            <div>
                              {[
                                u.dilution && `희석 ${u.dilution}`,
                                u.per_10a_amount !== null && u.per_10a_amount !== undefined && !u.dilution && `10a(300평)에 ${u.per_10a_amount}${u.per_10a_unit ?? ""}`,
                                u.timing,
                                typeof u.max_count === "number" && `${u.max_count}회 이내`,
                                typeof u.phi_days === "number" && `수확 ${u.phi_days}일 전까지`,
                              ]
                                .filter(Boolean)
                                .join(" / ") || missing}
                            </div>
                            {per && <div style={{ color: "#555", fontSize: 16 }}>{per}</div>}
                          </div>
                        );
                      })}
                      {otherRows.length > 8 && <div style={{ fontSize: 15, color: "#555" }}>이 작물의 나머지 {otherRows.length - 8}줄은 아래 사용 표(전체)에 있습니다.</div>}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {label.readable && indoorNote && <div style={S.card}>{indoorNote}</div>}
          {label.readable && weatherCard}

          {label.uses.length > 0 && (
            <details style={S.card}>
              <summary style={{ fontWeight: 900, minHeight: 32 }}>
                {label.source_label?.startsWith("라벨") ? "라벨에서 읽은 사용 표 (전체)" : label.source_label ? "제조사 사용법 (전체)" : official ? "공식 등록 사용 표 (전체)" : "라벨의 사용 표 (전체)"} · {label.uses.length}줄
              </summary>
              {label.uses.map((u, i) => (
                <div key={i} style={{ borderTop: i ? "1px solid #e5e7eb" : "none", padding: "8px 0", fontSize: 17 }}>
                  <b>{u.crop}</b>
                  {u.target ? ` · ${u.target}` : ""}
                  <div>
                    {[
                      u.dilution && `희석 ${u.dilution}`,
                      u.timing,
                      typeof u.max_count === "number" && `${u.max_count}회 이내`,
                      typeof u.phi_days === "number" && `수확 ${u.phi_days}일 전까지`,
                    ]
                      .filter(Boolean)
                      .join(" / ") || missing}
                  </div>
                </div>
              ))}
            </details>
          )}

          {needBackGuide && (
            <BackLabelGuide
              known={!!official}
              numbersOnly={!!official && !!chosenUse && dose.length === 0}
              canRecordOnly={label.uses.length === 0 || !chosenUse}
              loading={loading}
              onFile={(f) => void readLabel(official ? [f] : labelFiles[0] ? [labelFiles[0], f] : [f], true)}
            />
          )}

          {label.readable && (label.category === "비료" || label.category === "영양제") && curMode !== "베란다" && (
            <FertPanel
              crop={cur?.crop ?? ""}
              pyeong={cur?.area}
              use={chosenUse ?? null}
              npk={label.npk}
              ingredient={label.ingredient}
              netKg={label.net_kg}
            />
          )}
          {label.readable && (
            <button
              style={S.bigBtn}
              onClick={() => {
                setNextDays(fertNoun === "약" ? 10 : 7);
                setMode("record");
              }}
            >
              ✅ {label.category === "비료" || label.category === "영양제" ? "오늘 이것 줬어요" : "오늘 이 약 쳤어요"} (기록하기)
            </button>
          )}
        </>
      )}

      {/* ───────── 살포 기록 입력 ───────── */}
      {mode === "record" && label && cur && (
        <>
          <div style={S.card}>
            <b>{label.product_name}</b> · 오늘({niceDate(today())}) · {cur.name}
          </div>

          {/* 한눈에: 오늘 준 양 (위 화면에서 계산한 그대로) */}
          {dose.length > 0 && (
            <div style={{ ...S.card, fontSize: 19, fontWeight: 900, lineHeight: 1.5 }}>
              {dose.slice(0, 2).map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
          )}
          {offLabel && (
            <div style={S.warn}>
              라벨의 사용 표에 없는 작물·병해충입니다. 등록되지 않은 작물에 쓰면 안 되니, 치기 전에 농약사에 꼭 확인하세요.
            </div>
          )}
          {rotation && <div style={S.warn}>🔁 {rotation}</div>}
          {overCount && chosenUse && (
            <div style={S.warn}>
              이 밭에 올해 이미 {usedCount}번 기록했습니다. 라벨의 사용 횟수는 {chosenUse.max_count}회 이내입니다.
            </div>
          )}

          <label style={S.label}>🔔 다음에 또 {fertNoun === "약" ? "칠" : "줄"} 날, 휴대폰으로 알려 드릴까요?</label>
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            {[0, 7, 10, 14].map((d) => (
              <button key={d} data-testid={`next-${d}`} onClick={() => setNextDays(d)} style={{ ...chip(nextDays === d), flex: 1, fontSize: 18 }}>
                {d === 0 ? "안 함" : `${d}일 뒤`}
              </button>
            ))}
          </div>

          <button style={{ ...S.bigBtn, marginTop: 16 }} data-testid="save-spray" onClick={() => void saveSpray()}>
            💾 저장
          </button>

          {/* 다르게 했을 때만 여는 칸 */}
          <details style={{ ...S.card, marginTop: 12 }}>
            <summary style={{ fontSize: 17, fontWeight: 800, cursor: "pointer" }}>✏️ 다르게 했으면 고치기</summary>
            {label.uses.length > 1 && (
              <>
                <label style={S.label}>어디에 {fertNoun === "약" ? "쳤나요" : "줬나요"}?</label>
                <select style={S.input} value={useIdx} onChange={(e) => setUseIdx(Number(e.target.value))}>
                  <option value={-1}>고르기</option>
                  {label.uses.map((u, i) => (
                    <option key={i} value={i}>
                      {u.crop}
                      {u.target ? ` · ${u.target}` : ""}
                    </option>
                  ))}
                  <option value={-2}>이 목록에 없음</option>
                </select>
              </>
            )}
            {chosenUse?.dilution_x ? (
              <>
                <label style={S.label}>{isDilutionTank ? "통 크기(리터) — 위에서 고른 큰 통과 같은 값입니다" : "통 크기(리터)"}</label>
                <input
                  style={S.input}
                  inputMode="numeric"
                  value={String(isDilutionTank ? activeTankL ?? "" : tankL)}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9.]/g, "");
                    if (isDilutionTank) {
                      const v = Number(raw);
                      if (v > 0) pickTank(v);
                      else setTankPref(null);
                    } else {
                      setTankL(raw);
                    }
                  }}
                />
              </>
            ) : null}
            {plan?.waterL != null && cur.area && !onDrone ? (
              <>
                <label style={S.label}>실제로 쓴 물 (리터) — 적으면 다음부터 내 밭에 맞춰 계산해요</label>
                <input
                  style={S.input}
                  data-testid="used-water"
                  inputMode="decimal"
                  placeholder={`예: ${Math.round(plan.waterL)}`}
                  value={usedWater}
                  onChange={(e) => setUsedWater(e.target.value.replace(/[^0-9.]/g, ""))}
                />
              </>
            ) : null}
            <label style={S.label}>실제로 쓴 양</label>
            <input style={S.input} placeholder={curMode === "농사" ? "예: 20리터 3통" : "예: 분무기 1통"} value={amount} onChange={(e) => setAmount(e.target.value)} />
            <label style={S.label}>메모 (자판의 마이크로 말해도 됩니다)</label>
            <input style={S.input} value={memo} onChange={(e) => setMemo(e.target.value)} />
          </details>
        </>
      )}

      {/* ───────── 작물 사진 ───────── */}
      {mode === "growth" && cur && (
        <>
          {curCard}
          <label style={S.label}>메모 (자판의 마이크로 말해도 됩니다)</label>
          <input
            style={S.input}
            placeholder="예: 꽃이 피기 시작"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />
          <PhotoButtons testid="growth" disabled={loading} onFile={(f) => void savePhoto("growth", f)} />
        </>
      )}

      {/* ───────── 오늘 한 일 ───────── */}
      {mode === "work" && cur && (
        <>
          {curCard}
          <label style={S.label}>오늘 무슨 일을 했나요?</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {worksFor(curMode).map((w) => (
              <button key={w} onClick={() => setWork(w)} style={chip(work === w)}>
                {w}
              </button>
            ))}
          </div>
          <label style={S.label}>메모 (자판의 마이크로 말해도 됩니다)</label>
          <input
            style={S.input}
            placeholder="예: 복합비료 2포"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />
          <PhotoButtons
            testid="work"
            disabled={loading}
            guard={() => {
              if (!work) {
                setError("어떤 일을 했는지 골라 주세요.");
                return false;
              }
              return true;
            }}
            onFile={(f) => void savePhoto("work", f)}
          />
          <button style={S.subBtn} disabled={loading} onClick={() => void savePhoto("work", null)}>
            사진 없이 저장
          </button>
        </>
      )}

      {/* ───────── 저장 완료 ───────── */}
      {mode === "saved" && saved && (
        <>
          <div style={{ ...S.card, textAlign: "center" }}>
            <div style={{ width: 64, height: 64, borderRadius: 32, background: GREEN, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 8px" }}>
              <Icon name="check" size={40} />
            </div>
            <div style={{ fontSize: 22, fontWeight: 900 }}>
              <span style={srOnly}>✅ </span>일지에 남겼습니다
            </div>
            <div>
              {niceDate(saved.date)} · {saved.field}
              {saved.product ? ` · ${saved.product}` : ""}
              {saved.dose ? ` · ${saved.dose}` : ""}
              {saved.waterL ? ` · 물 ${Math.round(saved.waterL * 10) / 10}L` : ""}
              {saved.work ? ` · ${saved.work}` : ""}
            </div>
          </div>

          {saved.kind === "spray" && typeof saved.phiDays === "number" && saved.phiDays > 0 && (
            <div style={S.card}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }} aria-hidden="true">
                <div style={{ textAlign: "center" }}>
                  <div style={{ width: 18, height: 18, borderRadius: 9, background: C.dose, margin: "0 auto" }} />
                  <div style={{ fontSize: 14, fontWeight: 800, color: C.sub }}>오늘 침</div>
                </div>
                <div style={{ flex: 1, height: 6, borderRadius: 3, background: `repeating-linear-gradient(90deg, ${C.alert} 0 10px, transparent 10px 16px)`, marginBottom: 20 }} />
                <div style={{ fontSize: 15, fontWeight: 900, color: C.alert, marginBottom: 20 }}>{saved.phiDays}일 수확 금지</div>
                <div style={{ flex: 1, height: 6, borderRadius: 3, background: `repeating-linear-gradient(90deg, ${C.alert} 0 10px, transparent 10px 16px)`, marginBottom: 20 }} />
                <div style={{ textAlign: "center" }}>
                  <div style={{ width: 18, height: 18, borderRadius: 9, background: GREEN, margin: "0 auto" }} />
                  <div style={{ fontSize: 14, fontWeight: 800, color: GREEN }}>수확</div>
                </div>
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, textAlign: "center", marginTop: 6 }}>
                <span style={srOnly}>📅 </span>수확은 {niceDate(addDays(saved.date, saved.phiDays))}부터
              </div>
              <div style={srOnly}>라벨 기준: 수확 {saved.phiDays}일 전까지 사용</div>
            </div>
          )}

          {saved.nextDate && (
            <div style={S.card}>
              <b style={{ fontSize: 19 }}>🔔 {niceDate(saved.nextDate)} 아침 7시</b>
              <div style={{ marginTop: 4 }}>
                {pushState === "ok" && "이 휴대폰 알림창으로 알려 드립니다."}
                {pushState === "pending" && "알림을 맞추는 중입니다…"}
                {pushState === "denied" && "알림이 꺼져 있어요. 휴대폰 설정 → 알림에서 이 앱(인터넷 창)을 켜 주세요. 앱 첫 화면에도 표시해 드려요."}
                {pushState === "iphone-home" && "아이폰은 아래 공유 단추 → '홈 화면에 추가'로 앱을 깔면 알림이 옵니다. 지금은 앱 첫 화면에 표시해 드려요."}
                {(pushState === "unsupported" || pushState === "server") && "이 휴대폰에서는 알림을 보낼 수 없어 앱 첫 화면에 표시해 드려요."}
              </div>
              {pushState === "ok" && (
                <button style={{ ...S.subBtn, marginTop: 8 }} onClick={() => void testPush().then(setPushState)}>
                  📳 지금 시험 알림 받아 보기
                </button>
              )}
              {saved.moa && (saved.category === "살충제" || saved.category === "살균제") && (
                <div style={{ marginTop: 4 }}>오늘은 {saved.moa} 계통을 쳤으니, 다음에는 표시기호가 다른 약을 고르세요.</div>
              )}
            </div>
          )}

          {saved.kind === "spray" &&
            recommendFor(saved.category, curMode).map((p) => (
              <div key={p.name} style={S.card}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {p.image && (
                    <div
                      data-testid="dof-product-img"
                      style={{ flexShrink: 0, width: 88, height: 88, borderRadius: 12, border: `1px solid ${C.line}`, background: "#fff", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}
                    >
                      <img src={p.image} alt={p.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0, wordBreak: "keep-all" }}>
                    <span style={{ fontSize: 13, background: "#e5e7eb", borderRadius: 6, padding: "2px 6px" }}>광고</span>
                    <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4, lineHeight: 1.25 }}>{p.name}</div>
                    <div style={{ color: "#555", fontSize: 15, marginTop: 2 }}>{p.note} · 한국농수산TV 협찬 제품</div>
                  </div>
                </div>
                <a href={p.url} target="_blank" rel="noreferrer" style={S.linkBtn}>
                  제품 보기·구매
                </a>
              </div>
            ))}

          {(saved.kind === "spray" || saved.kind === "diag") && (
            <a
              href={kafNewsUrl(saved.crop, saved.target)}
              target="_blank"
              rel="noreferrer"
              data-testid="kaf-news-saved"
              style={{ ...S.subBtn, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", textDecoration: "none", color: GREEN, border: `2px solid ${GREEN}` }}
            >
              📰 이 병해 KAF뉴스 최신 대응법 &amp; 합법 영양제 보기
            </a>
          )}

          <button style={S.bigBtn} onClick={goHome}>
            처음으로
          </button>
          <button
            style={S.subBtn}
            onClick={() => {
              setDiaryField(saved.field);
              setMode("diary");
            }}
          >
            📖 이 밭 일지 보기
          </button>
        </>
      )}

      {/* ───────── 일지 ───────── */}
      {mode === "diary" && (
        <>
          <select style={S.input} value={diaryField} onChange={(e) => setDiaryField(e.target.value)}>
            <option value="">모든 밭</option>
            {Array.from(new Set(entries.map((e) => e.field))).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          {entries.length === 0 && <div style={S.card}>아직 기록이 없습니다. 사진을 찍어 보세요.</div>}
          {entries
            .filter((e) => !diaryField || e.field === diaryField)
            .map((e) => (
              <div key={e.id} style={{ ...S.card, display: "flex", gap: 12 }}>
                {e.thumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={e.thumb}
                    alt=""
                    style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 12, flexShrink: 0 }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 900 }}>
                    {niceDate(e.date)} · {e.field}
                    {e.crop ? ` (${e.crop})` : ""}
                  </div>
                  {e.kind === "spray" ? (
                    <div>
                      💊 {e.product}
                      {e.moa ? ` [${e.moa}]` : ""}
                      {e.dose ? ` · ${e.dose}` : ""}
                      {e.waterL ? ` · 물 ${Math.round(e.waterL * 10) / 10}L` : ""}
                      {e.amount ? ` · ${e.amount}` : ""}
                      {e.target ? ` · ${e.target}` : ""}
                    </div>
                  ) : (
                    <div>
                      {e.kind === "growth"
                        ? "🌿 작물 사진"
                        : e.kind === "diag"
                          ? `🩺 진단${e.target ? ` · ${e.target} 의심` : ""}`
                          : e.work ?? "🚜 작업"}
                    </div>
                  )}
                  {e.memo && <div style={{ color: "#555" }}>{e.memo}</div>}
                  {delId === e.id ? (
                    <div style={{ marginTop: 6, padding: 10, borderRadius: 12, background: C.alertSoft }} data-testid="delete-confirm">
                      <div style={{ fontWeight: 900, color: C.alert }}>이 기록을 지울까요? 지우면 되돌릴 수 없습니다.</div>
                      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                        <button
                          data-testid="delete-yes"
                          onClick={() => {
                            setDelId("");
                            void removeEntry(e.id);
                          }}
                          style={{ flex: 1, minHeight: 48, borderRadius: 12, border: "none", background: C.alert, color: "#fff", fontSize: 17, fontWeight: 900 }}
                        >
                          지우기
                        </button>
                        <button
                          data-testid="delete-no"
                          onClick={() => setDelId("")}
                          style={{ flex: 1, minHeight: 48, borderRadius: 12, border: "2px solid #cbd5e1", background: "#fff", color: "#111", fontSize: 17, fontWeight: 900 }}
                        >
                          그냥 두기
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDelId(e.id)}
                      style={{ border: "none", background: "none", color: "#b91c1c", fontSize: 15, padding: "6px 0" }}
                    >
                      지우기
                    </button>
                  )}
                </div>
              </div>
            ))}
          <div style={{ ...S.card, background: "#f8fafc" }} data-testid="share-toggle">
            <div style={{ fontSize: 17, fontWeight: 900 }}>농가 통계로 보내기: {share ? "켜짐" : "꺼짐"}</div>
            <div style={{ fontSize: 15, color: C.sub, marginTop: 2 }}>
              이름·전화번호·밭 이름은 보내지 않습니다. 지역(시·군)·작물·약 이름·약량·물량만 쌓여 "어떤 작물에 무엇을 얼마나 쳤는지" 자료가 됩니다.
            </div>
            <button
              style={{ ...S.subBtn, fontSize: 16 }}
              data-testid="share-switch"
              onClick={() => {
                const next = !share;
                setSharePref(next);
                setShare(next);
                if (next) void flushJournal().then(() => setPendingShare(pendingCount()));
                else setPendingShare(0);
              }}
            >
              {share ? "이 휴대폰 기록은 통계로 보내지 않기" : "통계로 보내기 다시 켜기"}
            </button>
            {getAccount() && (
              <button
                style={{ ...S.subBtn, fontSize: 16 }}
                data-testid="share-who"
                onClick={() => {
                  const next = !shareId;
                  setIdOn(next);
                  setShareId(next);
                }}
              >
                {shareId ? "가입 농가로 함께 보내기: 켜짐 (이름·전화번호는 보내지 않음)" : "가입 농가로 함께 보내기 (선택 · 기본은 익명)"}
              </button>
            )}
            {pendingShare > 0 && (
              <div style={{ marginTop: 6, fontSize: 14, color: C.sub }}>
                아직 못 보낸 기록 {pendingShare}건 — 신호가 잡히면 다시 보냅니다.
              </div>
            )}
          </div>
          {entries.length > 0 && (
            <button style={S.subBtn} onClick={downloadCsv}>
              📄 영농일지 파일로 내려받기
            </button>
          )}
        </>
      )}
    </main>
  );
}
