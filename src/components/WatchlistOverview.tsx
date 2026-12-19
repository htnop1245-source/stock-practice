"use client";

import Link from "next/link";
import { fmtNum, fmtPct, fmtPrice, trendArrow, trendClass } from "./format";
import { useWatchlist } from "./useWatchlist";

const MAX_ROWS = 12;

/** 首頁：我關注的股票（訂閱清單）的最新行情摘要 */
export default function WatchlistOverview() {
  const watch = useWatchlist();
  const items = watch.items.slice(0, MAX_ROWS);
  const loading = watch.status === "idle" || watch.status === "loading";

  return (
    <section aria-labelledby="my-watchlist" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="my-watchlist" className="text-lg font-semibold">
          我關注的股票
        </h2>
        <Link href="/subscriptions" className="text-sm text-accent hover:underline">
          管理訂閱、設定目標價 →
        </Link>
      </div>

      {watch.error && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{watch.error}</p>}

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl border border-border bg-surface" aria-busy="true" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">
          還沒有關注的股票。在下方推薦個股或
          <Link href="/screener" className="mx-1 text-accent hover:underline">
            全市場選股
          </Link>
          點 ☆ 即可加入。
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="tabular w-full min-w-[560px] text-sm">
            <thead className="border-b border-border bg-surface-2 text-xs text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">代號 / 名稱</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">收盤</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">漲跌幅</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">目標價</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">本益比</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">殖利率</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((s) => {
                const close = s.quote?.close ?? null;
                const hit = close !== null && s.targetPrice !== null && close <= s.targetPrice;
                return (
                  <tr key={s.code} className="hover:bg-surface-2">
                    <td className="px-3 py-2">
                      <Link href={`/stock/${s.code}`} className="hover:text-accent hover:underline">
                        <span className="font-medium">{s.code}</span> {s.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right">{fmtPrice(close)}</td>
                    <td className={`px-3 py-2 text-right ${trendClass(s.quote?.changePct ?? null)}`}>
                      <span aria-hidden className="mr-0.5 text-[10px]">{trendArrow(s.quote?.changePct ?? null)}</span>
                      {fmtPct(s.quote?.changePct ?? null, 2)}
                    </td>
                    <td className={`px-3 py-2 text-right ${hit ? "font-semibold text-warn" : ""}`}>
                      {s.targetPrice !== null ? fmtPrice(s.targetPrice) : "—"}
                      {hit && <span className="ml-1 text-xs">已到價</span>}
                    </td>
                    <td className="px-3 py-2 text-right">{fmtNum(s.quote?.pe ?? null)}</td>
                    <td className="px-3 py-2 text-right">{s.quote?.yield ? `${fmtNum(s.quote.yield)}%` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {watch.items.length > MAX_ROWS && (
            <p className="border-t border-border px-3 py-2 text-xs text-muted">
              另有 {watch.items.length - MAX_ROWS} 檔，
              <Link href="/subscriptions" className="text-accent hover:underline">
                查看全部
              </Link>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
