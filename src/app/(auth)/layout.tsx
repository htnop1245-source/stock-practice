import { Suspense } from "react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-center py-8 sm:py-14">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        {/* 表單讀取網址參數（登入後要回到的頁面），需要放在 Suspense 中 */}
        <Suspense fallback={<div className="h-80 animate-pulse rounded-lg bg-surface-2" />}>{children}</Suspense>
      </div>
    </div>
  );
}
