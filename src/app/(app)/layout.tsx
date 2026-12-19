import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";

// 需要登入才能使用的頁面（首頁選股、個股分析、我的訂閱）都放在 (app) 群組中。
// Proxy 只做「有沒有 cookie」的快速檢查；這裡到 MongoDB 確認 session 真的有效，
// 無效（過期、已登出、偽造）時導向登入頁，頁面內容與資料都不會產生。
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border border-border bg-surface" aria-busy="true" />}>
        <AuthGate>{children}</AuthGate>
      </Suspense>
    </div>
  );
}

async function AuthGate({ children }: { children: React.ReactNode }) {
  await requireUser();
  return children;
}
