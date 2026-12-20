// app/api/admin/diagnoses/route.ts

import { NextResponse } from "next/server";
import { getApps, initializeApp, cert } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { isAdmin, adminDenied } from "../../../../lib/adminAuth";

export const dynamic = "force-dynamic";

// Firebase Admin 초기화는 요청이 들어왔을 때만 한다.
// (모듈을 불러오는 시점에 실행하면 환경변수가 없는 배포에서 next build 의
//  "Collecting page data" 단계가 Service account 오류로 실패한다.)
let db: Firestore | null = null;

function getDb(): Firestore | null {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) return null;

  if (!db) {
    if (!getApps().length) {
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
    }
    db = getFirestore();
  }
  return db;
}

export async function GET(req: Request) {
  if (!isAdmin(req)) return adminDenied();

  const database = getDb();
  if (!database) {
    return NextResponse.json(
      { ok: false, error: "Firebase 환경변수가 없어 진단 기록을 불러올 수 없습니다." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const snapshot = await database
    .collection('diagnoses')
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();

  const data = snapshot.docs.map((doc) => doc.data());

  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
