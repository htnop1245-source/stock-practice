import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { Suspense } from "react";
import { getSectorReport } from "@/lib/analysis/sectors";
import SectorPicks from "@/components/SectorPicks";
import MarketIndices from "@/components/MarketIndices";
import StockSearch from "@/components/StockSearch";
import WatchlistOverview from "@/components/WatchlistOverview";

export default function Home() {
  return (
    <div className="space-y-7">
      <Suspense fallback={<div className="h-12" />}>
        <Greeting />
      </Suspense>
      <MarketIndices />
      <StockSearch />
      <WatchlistOverview />
      <Suspense fallback={<SectorPicksSkeleton />}>
        <SectorPicksLoader />
      </Suspense>
    </div>
  );
}

const dateFmt = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
});

function greetingFor(hour: number) {
  if (hour < 5) return "夜深了";
  if (hour < 11) return "早安";
  if (hour < 14) return "午安";
  if (hour < 18) return "下午好";
  return "晚安";
}

async function Greeting() {
  await connection();
  const user = await getSessionUser();
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", hour: "2-digit", hourCycle: "h23" }).format(now));
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">
        {greetingFor(hour)}{user ? `，${user.name}` : ""}
      </h1>
      <p className="tabular text-sm text-muted">{dateFmt.format(now)}</p>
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