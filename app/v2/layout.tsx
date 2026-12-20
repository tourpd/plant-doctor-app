import type { Metadata, Viewport } from "next";

// 농사일지 전용 이름·아이콘: 서버가 처음부터 내려 줘야 폰의 '홈 화면에 추가'가 이 아이콘을 쓴다
export const metadata: Metadata = {
  title: "포토닥터 농사일지",
  manifest: "/farm-diary/manifest.json",
  applicationName: "농사일지",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "농사일지" },
  icons: {
    icon: [
      { url: "/farm-diary/farm-diary-192.png?v=3", sizes: "192x192", type: "image/png" },
      { url: "/farm-diary/farm-diary-512.png?v=3", sizes: "512x512", type: "image/png" },
    ],
    apple: { url: "/farm-diary/farm-diary-apple-180.png?v=3", sizes: "180x180" },
  },
};

// viewportFit: cover — env(safe-area-inset-bottom)이 동작해 맨 아래 버튼이 안드로이드 3버튼 내비게이션 바에 가리지 않는다
export const viewport: Viewport = { themeColor: "#0F4D2E", viewportFit: "cover" };

export default function FarmDiaryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
