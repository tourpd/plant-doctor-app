// app/api/v2/fert/route.ts
// 작물별 비료 표준사용량(성분 kg/10a). 열쇠(DATA_GO_KR_KEY)가 없으면 no-key로 알려 준다.
import { NextResponse } from "next/server";
import { fertProbe, findFertStd } from "../../../v2/lib/fertStd";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const probe = new URL(req.url).searchParams.get("probe");
  if (probe) return NextResponse.json({ raw: await fertProbe(probe.replace(/\D/g, "").padStart(5, "0").slice(0, 5)) });
  const crop = (new URL(req.url).searchParams.get("crop") ?? "").replace(/[\r\n]/g, " ").trim().slice(0, 30);
  const r = await findFertStd(crop).catch(() => ({ ok: false as const, code: "not-found" as const }));
  return NextResponse.json(r, { headers: r.ok ? { "Cache-Control": "s-maxage=86400" } : {} });
}
