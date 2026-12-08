// 관리자(대표님) 전용: 가입한 농민 명단 — 이름·전화번호·지역·작물·면적·밭 상태
import { NextResponse } from "next/server";
import { isAdmin, adminDenied } from "../../../../lib/adminAuth";
import { farmersReady, listFarmers } from "../../../v2/lib/farmers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isAdmin(req)) return adminDenied();
  if (!farmersReady()) return NextResponse.json({ ok: false, error: "저장소 준비 중" }, { status: 503 });
  const list = await listFarmers();
  const rows = list.map((f) => ({
    name: f.name,
    phone: f.phone,
    joined: new Date(f.createdAt + 9 * 3600e3).toISOString().slice(0, 10),
    marketing: !!f.marketing, // 판매 안내 동의 여부 — 동의하지 않은 분께는 광고 연락을 하면 안 된다
    push: !!f.subscription,
    fields: (f.fields ?? []).map((x) => ({
      name: x.name,
      crop: x.crop ?? "",
      mode: x.mode ?? "농사",
      area: x.area ?? null,
      region: x.region ?? "",
      addr: (x.spot as { addr?: string } | undefined)?.addr ?? "",
      jimok: (x.spot as { jimok?: string } | undefined)?.jimok ?? "",
      watch: f.watch?.[x.name] ?? null,
    })),
  }));
  return NextResponse.json({ ok: true, total: rows.length, rows }, { headers: { "Cache-Control": "no-store" } });
}
