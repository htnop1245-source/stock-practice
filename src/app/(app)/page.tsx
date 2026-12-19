import { connection } from "next/server";
import { Suspense } from "react";
import { getSectorReport } from "@/lib/analysis/sectors";
import SectorPicks from "@/components/SectorPicks";
import Link from "next/link";
import MarketIndices from "@/components/MarketIndices";
import StockSearch from "@/components/StockSearch";
import WatchlistOverview from "@/components/WatchlistOverview";

export default function Home() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">今日總覽</h1>
          <p className="mt-1 text-sm text-muted">你關注的股票，以及本週值得觀察買進的族群與個股。</p>
        </div>
        <Link
          href="/screener"
          className="rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent"
        >
          全市場選股 →
        </Link>
      </div>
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