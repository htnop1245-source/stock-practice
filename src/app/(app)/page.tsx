import { connection } from "next/server";
import { Suspense } from "react";
import { getScreenerData } from "@/lib/analysis/screener";
import { getSectorReport } from "@/lib/analysis/sectors";
import SectorPicks from "@/components/SectorPicks";
import Screener from "@/components/Screener";

export default function Home() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">快速選股</h1>
        <p className="mt-1 text-sm text-muted">
          用預設條件或自訂篩選找出標的，點選任一檔即可查看基本面、技術面、籌碼面分析與參考進場價。
        </p>
      </div>
      <Suspense fallback={<SectorPicksSkeleton />}>
        <SectorPicksLoader />
      </Suspense>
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

async function SectorPicksLoader() {
  await connection();
  const result = await getSectorReport().then(
    (report) => ({ report, error: null }),
    (error: unknown) => ({ report: null, error }),
  );
  if (!result.report) {
    return (
      <div className="rounded-xl border border-border bg-surface p-4 text-sm">
        <p className="font-medium">本週觀察族群暫時無法產生</p>
        <p className="mt-1 text-muted">
          {result.error instanceof Error ? result.error.message : String(result.error)}
        </p>
      </div>
    );
  }
  return <SectorPicks report={result.report} />;
}

function SectorPicksSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <p className="text-sm text-muted">
        正在分析近一週各族群的技術面、籌碼面、基本面與新聞面…（第一次需要下載約 10 個交易日的全市場資料，約 30 秒，之後會使用快取）
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
        ))}
      </div>
    </div>
  );
}