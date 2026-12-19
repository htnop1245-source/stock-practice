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

  if (!items) {
    return (
      <div className="grid gap-3 sm:grid-cols-3" aria-busy={!error}>
        {["加權指數", "櫃買指數", "台指期近月"].map((name) => (
          <div key={name} className="rounded-xl border border-border bg-surface px-4 py-3">
            <p className="text-sm text-muted">{name}</p>
            <p className="mt-1 text-sm text-muted">{error ? "暫時無法取得" : "載入中…"}</p>
          </div>
        ))}
      </div>
    );
  }

  return (
    <section aria-label="大盤行情" className="grid gap-3 sm:grid-cols-3">
      {items.map((q) => (
        <div key={q.id} className="rounded-xl border border-border bg-surface px-4 py-3">
          <p className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{q.name}</span>
            {q.label && <span className="text-xs text-muted">{q.label}</span>}
          </p>
          <p className="tabular mt-1 flex flex-wrap items-baseline gap-x-3">
            <span className={`text-2xl font-semibold ${trendClass(q.change)}`}>{fmtNum(q.last, 2)}</span>
            <span className={`text-sm ${trendClass(q.change)}`}>
              <span aria-hidden className="mr-0.5 text-[10px]">{trendArrow(q.change)}</span>
              {q.change !== null ? fmtNum(Math.abs(q.change), 2) : "—"}（{fmtPct(q.changePct, 2)}）
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">{q.time ?? "—"}</p>
        </div>
      ))}
    </section>
  );
}
