import type { Metadata } from "next";
import { Geist, Geist_Mono, Noto_Sans_TC } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import UserMenu from "@/components/UserMenu";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// 中文字型：字檔依 unicode-range 分片載入，不預先載入
const notoSansTc = Noto_Sans_TC({
  variable: "--font-noto-tc",
  weight: ["400", "500", "700"],
  preload: false,
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "台股分析網",
  description: "整合證交所、櫃買中心、期交所與公開資訊觀測站資料，從基本面、技術面、籌碼面評分台股，並以三種估價法提供參考進場價與停利、停損價位。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-Hant-TW"
      className={`${geistSans.variable} ${geistMono.variable} ${notoSansTc.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <header className="sticky top-0 z-30 bg-nav text-nav-fg">
          <div className="mx-auto flex h-12 max-w-7xl items-center gap-3 px-4 sm:gap-6">
            <Link href="/" className="flex shrink-0 items-center gap-2">
              <span
                aria-hidden
                className="flex h-6 w-6 items-center justify-center rounded-sm bg-nav-fg text-[11px] font-bold tracking-tight text-nav"
              >
                TW
              </span>
              <span className="hidden text-sm font-semibold tracking-wide sm:inline">台股分析網</span>
            </Link>
            <Suspense fallback={<div className="ml-auto h-8 w-40" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-border">
          <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-5 text-[11px] leading-relaxed text-muted">
            <p>
              資料來源：臺灣證券交易所、證券櫃檯買賣中心、臺灣期貨交易所、公開資訊觀測站、臺灣集中保管結算所、FinMind。
            </p>
            <p>本網站之分數與價格皆為規則式計算之參考值，不構成投資建議；投資前請自行判斷並承擔風險。</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
