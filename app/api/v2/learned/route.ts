// app/api/v2/learned/route.ts — 관리자 전용 (x-admin-key)
// GET ?kind=misses : 농민이 찾았는데 자료에 없던 이름 (많이 찾은 순)
// GET ?kind=labels : 라벨에서 읽어 기억해 둔 제품
// POST { name, verified } : 사람이 확인한 제품에 '확인됨' 표시
import { NextResponse } from "next/server";
import { isAdmin, adminDenied } from "../../../../lib/adminAuth";
import { listLearned, removeLearned, setVerified } from "../../../v2/lib/learned";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isAdmin(req)) return adminDenied();
  const kind = new URL(req.url).searchParams.get("kind") === "labels" ? "labels" : "misses";
  const items = await listLearned(kind).catch(() => []);
  return NextResponse.json({ ok: true, kind, items }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!isAdmin(req)) return adminDenied();
  const body = (await req.json().catch(() => null)) as { name?: string; verified?: boolean } | null;
  if (!body?.name) return NextResponse.json({ ok: false, error: "name이 필요합니다." }, { status: 400 });
  const ok = await setVerified(body.name, body.verified !== false).catch(() => false);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}

export async function DELETE(req: Request) {
  if (!isAdmin(req)) return adminDenied();
  const name = new URL(req.url).searchParams.get("name") ?? "";
  if (!name) return NextResponse.json({ ok: false, error: "name이 필요합니다." }, { status: 400 });
  const ok = await removeLearned(name).catch(() => false);
  return NextResponse.json({ ok });
}
