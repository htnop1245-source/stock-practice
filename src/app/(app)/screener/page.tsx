import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getScreenerData } from "@/lib/analysis/screener";
import Screener from "@/components/Screener";

export const metadata: Metadata = {
  title: "全市場選股｜台股進場價評估",
};

export default function ScreenerPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">全市場選股</h1>
        <p className="mt-1 text-sm text-muted">
          用預設條件或自訂篩選找出標的，點選任一檔即可查看基本面、技術面、籌碼面分析與參考進場價。
        </p>
      </div>
      <Suspense fallback={<ScreenerSkeleton />}>
        <ScreenerLoader />
      </Suspense>
    </div>
  );
}

async function ScreenerLoader() {
  await connection();
  const result = await getScreenerData().then(
    (data) => ({ data, error: null }),
    (error: unknown) => ({ data: null, error }),
  );
  if (!result.data) {
    return (
      <div className="rounded-xl border border-border bg-surface p-6 text-sm">
        <p className="font-medium text-up">無法取得行情資料</p>
        <p className="mt-1 text-muted">
          {result.error instanceof Error ? result.error.message : String(result.error)}
        </p>
      </div>
    );
  }
  return <Screener data={result.data} />;
}

function ScreenerSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-40 animate-pulse rounded-xl border border-border bg-surface" />
      <p className="text-sm text-muted">正在載入全部上市、上櫃股票行情…</p>
      <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
    </div>
  );
}
