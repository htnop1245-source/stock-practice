import Link from "next/link";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSectorReport } from "@/lib/analysis/sectors";
import { getMarketQuotes } from "@/lib/market/indices";
import { fmtNum, fmtPct, fmtPrice, trendArrow, trendClass } from "@/components/format";
import { summaryReasons } from "@/components/SectorPicks";
import WatchlistOverview from "@/components/WatchlistOverview";

// Landing page 中需要即時資料或登入狀態的區塊，各自放在 Suspense 裡串流顯示。

/** 主要行動按鈕：已登入顯示「進入總覽」，未登入顯示註冊與登入 */
export async function HeroActions() {
  const user = await getSessionUser();
  if (user) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/dashboard" className="rounded-md bg-nav-fg px-5 py-2.5 text-sm font-medium text-nav transition-opacity hover:opacity-90">
          進入我的總覽
        </Link>
        <span className="text-sm text-nav-muted">{user.name}，歡迎回來</span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href="/register" className="rounded-md bg-nav-fg px-5 py-2.5 text-sm font-medium text-nav transition-opacity hover:opacity-90">
        免費註冊
      </Link>
      <Link href="/login" className="rounded-md border border-white/20 px-5 py-2.5 text-sm text-nav-fg transition-colors hover:border-white/50">
        登入
      </Link>
    </div>
  );
}

export function HeroActionsFallback() {
  return <div className="h-10 w-56" aria-hidden />;
}

/** 已登入時顯示使用者關注的股票；未登入不顯示 */
export async function MyWatchlist() {
  const user = await getSessionUser();
  if (!user) return null;
  return (
    <section className="border-b border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <WatchlistOverview />
      </div>
    </section>
  );
}

/** 即時大盤行情列 */
export async function LiveMarket() {
  await connection();
  const quotes = await getMarketQuotes().catch(() => null);
  if (!quotes) return null;
  return (
    <dl className="grid divide-y divide-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {quotes.map((q) => (
        <div key={q.id} className="flex items-baseline justify-between gap-4 px-6 py-4 sm:block">
          <dt className="text-xs text-nav-muted">
            {q.name}
            {q.label && <span className="ml-2 text-[10px]">{q.label}</span>}
          </dt>
          <dd className="tabular sm:mt-1">
            <span className="text-xl font-semibold text-nav-fg">{fmtNum(q.last, 2)}</span>
            <span className={`ml-2 text-xs ${q.change ? (q.change > 0 ? "text-[#ff8a80]" : "text-[#69d29b]") : "text-nav-muted"}`}>
              <span aria-hidden className="mr-0.5 text-[9px]">{trendArrow(q.change)}</span>
              {fmtPct(q.changePct, 2)}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function LiveMarketFallback() {
  return <div className="h-[76px]" aria-hidden />;
}

/** 本週觀察族群：族群、分數、推薦原因與推薦觀察個股 */
export async function WeeklySectors() {
  await connection();
  const report = await getSectorReport().catch(() => null);
  if (!report) {
    return <p className="text-sm text-muted">本週族群分析產生中，請稍後再來看看。</p>;
  }
  return (
    <ol className="grid gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-3">
      {report.picks.map((p, i) => (
        <li key={p.kind} className="flex flex-col bg-surface p-6">
          <p className="tabular text-[11px] tracking-wide text-muted">
            {String(i + 1).padStart(2, "0")}　{p.title}
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-3">
            <p className="text-xl font-semibold">{p.stats.industry}</p>
            <p className="tabular text-2xl font-semibold">{p.score}</p>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">{p.tagline}</p>

          <div className="mt-5">
            <p className="text-[11px] text-muted">推薦原因</p>
            <dl className="tabular mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              {summaryReasons(p.stats, report.market, p.news).map((r) => (
                <div key={r.dimension} className="contents">
                  <dt className="text-xs leading-5 text-muted">{r.dimension}</dt>
                  <dd>{r.text}</dd>
                </div>
              ))}
            </dl>
          </div>

          {p.stocks.length > 0 && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="flex justify-between text-[11px] text-muted">
                <span>推薦觀察個股</span>
                <span>收盤　5 日漲跌</span>
              </p>
              <ol className="mt-1 divide-y divide-border">
                {p.stocks.map((s) => (
                  <li key={s.code} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <Link href={`/stock/${s.code}`} className="min-w-0 truncate hover:text-accent hover:underline">
                      <span className="tabular font-medium">{s.code}</span> {s.name}
                    </Link>
                    <span className="tabular flex shrink-0 items-center gap-3">
                      <span>{fmtPrice(s.close)}</span>
                      <span className={`w-14 text-right text-xs ${trendClass(s.ret5)}`}>{fmtPct(s.ret5, 1)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

export function WeeklySectorsFallback() {
  return <div className="h-64 animate-pulse rounded-md border border-border bg-surface" aria-busy="true" />;
}
