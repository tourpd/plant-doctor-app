import type { Metadata, Viewport } from "next";
import { Inter, Roboto_Mono } from "next/font/google"; // ✅ 대체 폰트
import "./globals.css";

// ✅ Inter 폰트 (대체 for Geist Sans)
const inter = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// ✅ Roboto Mono (대체 for Geist Mono)
const robotoMono = Roboto_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * ✅ 포토닥터 PWA 메타데이터
 */
export const metadata: Metadata = {
  title: "포토닥터",
  description: "사진 한 장으로 당신의 작물을 진단합니다",
  // 머리 태그를 metadata로 둔다: 그래야 /v2(농사일지)가 자기 이름·아이콘으로 덮어쓸 수 있다 (포토닥터 출력은 그대로)
  manifest: "/manifest.json",
  applicationName: "포토닥터",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "포토닥터" },
  icons: {
    icon: "/logo-photodoctor.png",
    apple: "/logo-photodoctor.png",
  },
};

export const viewport: Viewport = { themeColor: "#2ecc71" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">

      <body className={`${inter.variable} ${robotoMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}