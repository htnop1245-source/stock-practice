import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import UserMenu from "@/components/UserMenu";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "台股選股與進場價評估",
  description: "整合證交所 OpenAPI、公開資訊觀測站與集保結算所資料，分析基本面、技術面、籌碼面",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-Hant-TW"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
            <Link href="/" className="text-base font-semibold">
              台股進場價評估
            </Link>
            <span className="hidden text-sm text-muted sm:inline">
              基本面 · 技術面 · 籌碼面
            </span>
            <Suspense fallback={<div className="ml-auto h-8 w-40" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-border bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-4 text-xs leading-relaxed text-muted">
            資料來源：FinMind、臺灣證券交易所 OpenAPI、公開資訊觀測站（經證交所開放資料）、臺灣集中保管結算所開放資料。
            本網站所有分數與價格皆為規則式計算的參考值，不構成投資建議，投資前請自行判斷並承擔風險。
          </div>
        </footer>
      </body>
    </html>
  );
}
