import { connection } from "next/server";
import { Suspense } from "react";
import { getSectorReport } from "@/lib/analysis/sectors";
import SectorPicks from "@/components/SectorPicks";
import MarketIndices from "@/components/MarketIndices";
import StockSearch from "@/components/StockSearch";
import WatchlistOverview from "@/components/WatchlistOverview";

export default function Home() {
  return (
    <div className="space-y-7">
      <h1 className="sr-only">總覽</h1>
      <MarketIndices />
      <StockSearch />
      <WatchlistOverview />
      <Suspense fallback={<SectorPicksSkeleton />}>
        <SectorPicksLoader />
      </Suspense>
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
        正在分析近一週各族群的技術面、籌碼面、基本面與新聞面…（伺服器剛啟動時需要先下載全市場資料，之後會直接使用快取）
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
        ))}
      </div>
    </div>
  );
}