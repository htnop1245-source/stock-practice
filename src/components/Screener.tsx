"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import type { ScreenerData, ScreenerRow } from "@/lib/analysis/screener";
import { fmtNum, fmtPct, fmtPrice, trendArrow, trendClass } from "./format";
import StarIcon from "./StarIcon";
import { useWatchlist } from "./useWatchlist";

type SortKey = keyof Pick<
  ScreenerRow,
  "code" | "close" | "changePct" | "valueYi" | "pe" | "yield" | "pb" | "revYoy" | "cumRevYoy"
>;

type Preset = {
  id: string;
  label: string;
  hint: string;
  filter: (r: ScreenerRow) => boolean;
  sort?: { key: SortKey; dir: 1 | -1 };
};

const PRESETS: Preset[] = [
  { id: "all", label: "全部", hint: "依成交值排序", filter: () => true },
  {
    id: "dividend",
    label: "高殖利率",
    hint: "殖利率 ≥ 5% 且本益比 ≤ 20",
    filter: (r) => (r.yield ?? 0) >= 5 && r.pe !== null && r.pe > 0 && r.pe <= 20,
    sort: { key: "yield", dir: -1 },
  },
  {
    id: "value",
    label: "低本益比",
    hint: "0 < 本益比 ≤ 12 且股價淨值比 ≤ 1.5",
    filter: (r) => r.pe !== null && r.pe > 0 && r.pe <= 12 && (r.pb ?? 99) <= 1.5,
    sort: { key: "pe", dir: 1 },
  },
  {
    id: "growth",
    label: "營收成長",
    hint: "月營收年增 ≥ 20% 且累計年增 ≥ 10%",
    filter: (r) => (r.revYoy ?? -1) >= 20 && (r.cumRevYoy ?? -1) >= 10,
    sort: { key: "revYoy", dir: -1 },
  },
  {
    id: "hot",
    label: "成交熱門",
    hint: "成交值前 30 名",
    filter: () => true,
    sort: { key: "valueYi", dir: -1 },
  },
  { id: "watch", label: "我的訂閱", hint: "點表格左側星號訂閱股票", filter: () => true },
];

const PAGE_SIZE = 50;

function numOrNull(s: string): number | null {
  if (s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export default function Screener({ data }: { data: ScreenerData }) {
  const router = useRouter();
  const watch = useWatchlist();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [presetId, setPresetId] = useState("all");
  const [industry, setIndustry] = useState("");
  const [includeEtf, setIncludeEtf] = useState(false);
  const [market, setMarket] = useState<"" | "上市" | "上櫃">("");
  const [peMax, setPeMax] = useState("");
  const [yieldMin, setYieldMin] = useState("");
  const [pbMax, setPbMax] = useState("");
  const [revMin, setRevMin] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  const preset = PRESETS.find((p) => p.id === presetId)!;

  const industries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data.rows) if (r.isStock) counts.set(r.industry, (counts.get(r.industry) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.rows]);

  const rows = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const pe = numOrNull(peMax), y = numOrNull(yieldMin), pb = numOrNull(pbMax), rev = numOrNull(revMin);
    let list = data.rows.filter((r) => {
      if (q) return r.code.toLowerCase().startsWith(q) || r.name.toLowerCase().includes(q);
      if (presetId === "watch") return watch.list.includes(r.code);
      if (!includeEtf && !r.isStock) return false;
      if (market && r.market !== market) return false;
      if (industry && r.industry !== industry) return false;
      if (!preset.filter(r)) return false;
      if (pe !== null && !(r.pe !== null && r.pe > 0 && r.pe <= pe)) return false;
      if (y !== null && !((r.yield ?? 0) >= y)) return false;
      if (pb !== null && !(r.pb !== null && r.pb <= pb)) return false;
      if (rev !== null && !((r.revYoy ?? -Infinity) >= rev)) return false;
      return true;
    });
    const s = sort ?? preset.sort;
    if (s) {
      list = [...list].sort((a, b) => {
        const av = a[s.key], bv = b[s.key];
        if (av === null && bv === null) return 0;
        if (av === null) return 1;
        if (bv === null) return -1;
        return (av < bv ? -1 : av > bv ? 1 : 0) * s.dir;
      });
    }
    if (presetId === "hot" && !q) list = list.slice(0, 30);
    return list;
  }, [data.rows, deferredQuery, presetId, preset, industry, market, includeEtf, peMax, yieldMin, pbMax, revMin, sort, watch.list]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  const resetPage = () => setPage(0);
  const toggleSort = (key: SortKey) => {
    resetPage();
    setSort((cur) =>
      cur?.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === "code" || key === "pe" || key === "pb" ? 1 : -1 },
    );
  };
  const activeSort = sort ?? preset.sort;

  const header = (key: SortKey, label: string, align: "left" | "right" = "right") => (
    <th scope="col" className={`px-3 py-2 font-medium ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className="inline-flex items-center gap-1 hover:text-foreground"
        aria-label={`依${label}排序`}
      >
        {label}
        <span aria-hidden className="w-2 text-[10px]">
          {activeSort?.key === key ? (activeSort.dir === 1 ? "▲" : "▼") : ""}
        </span>
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      {/* 搜尋與快速篩選 */}
      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">搜尋股票</span>
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                resetPage();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                const typed = query.trim().toUpperCase();
                // 清單只有上市、上櫃；輸入其他代號（例如興櫃）時直接開啟個股頁
                if (/^[0-9][0-9A-Z]{3,5}$/.test(typed) && !rows.some((r) => r.code === typed)) {
                  router.push(`/stock/${typed}`);
                } else if (rows.length > 0) router.push(`/stock/${rows[0].code}`);
              }}
              placeholder="輸入代號或名稱，例如 2330、台積電（按 Enter 開啟）"
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm outline-none focus:border-accent"
            />
          </label>
          <select
            value={market}
            onChange={(e) => {
              setMarket(e.target.value as typeof market);
              resetPage();
            }}
            className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm"
            aria-label="市場"
          >
            <option value="">上市 + 上櫃</option>
            <option value="上市">只看上市</option>
            <option value="上櫃">只看上櫃</option>
          </select>
          <select
            value={industry}
            onChange={(e) => {
              setIndustry(e.target.value);
              resetPage();
            }}
            className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm"
            aria-label="產業"
          >
            <option value="">全部產業</option>
            {industries.map(([name, count]) => (
              <option key={name} value={name}>
                {name}（{count}）
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="快速選股">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={presetId === p.id}
              onClick={() => {
                setPresetId(p.id);
                setSort(null);
                resetPage();
              }}
              title={p.hint}
              className={`rounded-md border px-3 py-1 text-sm transition-colors ${
                presetId === p.id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
              }`}
            >
              {p.label}
              {p.id === "watch" && watch.list.length > 0 ? `（${watch.list.length}）` : ""}
            </button>
          ))}
          <span className="self-center text-xs text-muted">{preset.hint}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {[
            { label: "本益比 ≤", value: peMax, set: setPeMax, ph: "例如 15" },
            { label: "殖利率 ≥ (%)", value: yieldMin, set: setYieldMin, ph: "例如 4" },
            { label: "股價淨值比 ≤", value: pbMax, set: setPbMax, ph: "例如 2" },
            { label: "月營收年增 ≥ (%)", value: revMin, set: setRevMin, ph: "例如 10" },
          ].map((f) => (
            <label key={f.label} className="flex flex-col gap-1">
              <span className="text-xs text-muted">{f.label}</span>
              <input
                inputMode="decimal"
                value={f.value}
                placeholder={f.ph}
                onChange={(e) => {
                  f.set(e.target.value);
                  resetPage();
                }}
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 outline-none focus:border-accent"
              />
            </label>
          ))}
          <label className="flex items-end gap-2 pb-1.5">
            <input
              type="checkbox"
              checked={includeEtf}
              onChange={(e) => {
                setIncludeEtf(e.target.checked);
                resetPage();
              }}
            />
            <span className="text-muted">包含 ETF / 其他</span>
          </label>
        </div>
      </div>

      {data.warnings.map((w) => (
        <p key={w} className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          {w}
        </p>
      ))}

      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted">
        <span>
          共 <strong className="text-foreground">{rows.length}</strong> 檔
          {query ? "（搜尋時忽略其他篩選條件）" : ""}
        </span>
        <span>
          上市行情 {data.date || "—"}
          {data.tpexDate ? ` · 上櫃行情 ${data.tpexDate}` : ""}
          {data.revenueMonth ? ` · 營收月份 ${data.revenueMonth}` : ""}
        </span>
      </div>

      {/* 結果表格 */}
      <div className="relative overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="tabular w-full min-w-[860px] text-sm">
          <thead className="border-b border-border bg-surface-2 text-xs text-muted">
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <span className="sr-only">訂閱</span>
              </th>
              {header("code", "代號 / 名稱", "left")}
              <th scope="col" className="px-3 py-2 text-left font-medium">產業</th>
              {header("close", "收盤")}
              {header("changePct", "漲跌幅")}
              {header("valueYi", "成交值(億)")}
              {header("pe", "本益比")}
              {header("yield", "殖利率")}
              {header("pb", "淨值比")}
              {header("revYoy", "月營收年增")}
              {header("cumRevYoy", "累計營收年增")}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={r.code}
                onClick={() => router.push(`/stock/${r.code}`)}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-2"
              >
                <td className="px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      watch.toggle(r.code, r.name);
                    }}
                    aria-label={watch.has(r.code) ? `取消訂閱 ${r.name}` : `訂閱 ${r.name}`}
                    aria-pressed={watch.has(r.code)}
                    className={`flex items-center ${watch.has(r.code) ? "text-warn" : "text-muted/70 hover:text-foreground"}`}
                  >
                    <StarIcon filled={watch.has(r.code)} />
                  </button>
                </td>
                <td className="px-3 py-2">
                  <span className="font-medium">{r.code}</span>{" "}
                  <span>{r.name}</span>
                  {r.market === "上櫃" && (
                    <span className="ml-1.5 rounded bg-surface-2 px-1 py-0.5 text-[10px] text-muted">櫃</span>
                  )}
                </td>
                <td className="px-3 py-2 text-muted">{r.industry}</td>
                <td className="px-3 py-2 text-right">{fmtPrice(r.close)}</td>
                <td className={`px-3 py-2 text-right ${trendClass(r.changePct)}`}>
                  <span aria-hidden className="mr-0.5 text-[10px]">{trendArrow(r.changePct)}</span>
                  {fmtPct(r.changePct, 2)}
                </td>
                <td className="px-3 py-2 text-right">{fmtNum(r.valueYi, 2)}</td>
                <td className="px-3 py-2 text-right">{fmtNum(r.pe)}</td>
                <td className="px-3 py-2 text-right">{r.yield ? `${fmtNum(r.yield)}%` : "—"}</td>
                <td className="px-3 py-2 text-right">{fmtNum(r.pb)}</td>
                <td className={`px-3 py-2 text-right ${trendClass(r.revYoy)}`}>{fmtPct(r.revYoy)}</td>
                <td className={`px-3 py-2 text-right ${trendClass(r.cumRevYoy)}`}>{fmtPct(r.cumRevYoy)}</td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={11} className="px-3 py-10 text-center text-muted">
                  {presetId === "watch" && !query ? "還沒有訂閱的股票，點表格左側的星號訂閱。" : "沒有符合條件的股票，試著放寬篩選條件。"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
            className="rounded-lg border border-border bg-surface px-3 py-1 disabled:opacity-40"
          >
            上一頁
          </button>
          <span className="text-muted">
            {currentPage + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={currentPage >= pageCount - 1}
            onClick={() => setPage(currentPage + 1)}
            className="rounded-lg border border-border bg-surface px-3 py-1 disabled:opacity-40"
          >
            下一頁
          </button>
        </div>
      )}
    </div>
  );
}
