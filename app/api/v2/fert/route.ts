// app/api/v2/fert/route.ts
// 작물별 비료 표준사용량(성분 kg/10a). 열쇠(DATA_GO_KR_KEY)가 없으면 no-key로 알려 준다.
import { NextResponse } from "next/server";
import { buildCropList, fertProbe, findFertStd, prscProbe } from "../../../v2/lib/fertStd";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const probe = new URL(req.url).searchParams.get("probe");
  if (probe) return NextResponse.json({ raw: await fertProbe(probe.replace(/\D/g, "").padStart(5, "0").slice(0, 5)) });
  // 점검용: 지번별 비료사용처방 (정해진 값 필요)
  const prsc = new URL(req.url).searchParams.get("prsc");
  if (prsc && new URL(req.url).searchParams.get("k") === "c0d88bef6145") {
    const pnus = prsc.split(",").map((v) => v.replace(/\D/g, "")).filter((v) => v.length === 19).slice(0, 10);
    const cc = (new URL(req.url).searchParams.get("cc") ?? "00021").replace(/\D/g, "").padStart(5, "0").slice(0, 5);
    const out: Record<string, string> = {};
    const v1 = new URL(req.url).searchParams.get("v") === "1";
    for (const p of pnus) {
      out[p] = await prscProbe(p, cc, v1);
      await new Promise((r) => setTimeout(r, 300));
    }
    return NextResponse.json(out);
  }
  // 관리용: 작물표 만들기 (하루 한도를 아끼려고 아무나 못 부르게 정해진 값을 요구)
  const build = new URL(req.url).searchParams.get("build");
  if (build && build === "c0d88bef6145") {
    const from = Number(new URL(req.url).searchParams.get("from") ?? 1) || 1;
    return NextResponse.json(await buildCropList(from, from + 149));
  }
  const crop = (new URL(req.url).searchParams.get("crop") ?? "").replace(/[\r\n]/g, " ").trim().slice(0, 30);
  const r = await findFertStd(crop).catch(() => ({ ok: false as const, code: "not-found" as const }));
  return NextResponse.json(r, { headers: r.ok ? { "Cache-Control": "s-maxage=86400" } : {} });
}
