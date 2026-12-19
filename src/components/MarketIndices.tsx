"use client";

import { useEffect, useState } from "react";
import type { MarketQuote } from "@/lib/market/indices";
import { fmtNum, fmtPct, trendArrow, trendClass } from "./format";

const REFRESH_MS = 30_000;

/** 首頁大盤行情：加權指數、櫃買指數、台指期近月；分頁在前景時每 30 秒更新 */
export default function MarketIndices() {
  const [items, setItems] = useState<MarketQuote[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/market");
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        if (alive) {
          setItems(body.items);
          setError(false);
        }
      } catch {
        if (alive) setError(true);
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const names = ["加權指數", "櫃買指數", "台指期近月"];
  return (
    <section
      aria-label="大盤行情"
      aria-busy={!items && !error}
      className="grid divide-y divide-border border border-border bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0"
    >
      {(items ?? names.map((name) => ({ id: name, name, label: null, last: null, change: null, changePct: null, time: null }))).map((q) => (
        <div key={q.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-medium">{q.name}</p>
            <p className="truncate text-[11px] text-muted">
              {items ? [q.label, q.time].filter(Boolean).join("・") || "—" : error ? "暫時無法取得" : "載入中…"}
            </p>
          </div>
          <div className={`tabular text-right ${trendClass(q.change)}`}>
            <p className="text-lg font-semibold leading-tight">{fmtNum(q.last, 2)}</p>
            <p className="text-xs">
              <span aria-hidden className="mr-0.5 text-[9px]">{trendArrow(q.change)}</span>
              {q.change !== null ? fmtNum(Math.abs(q.change), 2) : "—"}
              <span className="ml-1.5">{fmtPct(q.changePct, 2)}</span>
            </p>
          </div>
        </div>
      ))}
    </section>
  );
}
