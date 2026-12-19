"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Subscription } from "@/lib/subscriptions";
import { fmtNum, fmtPct, fmtPrice, trendArrow, trendClass } from "./format";
import { useWatchlist } from "./useWatchlist";

type SortKey = "addedAt" | "code" | "changePct" | "sinceAdded" | "toTarget" | "yield" | "pe";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "addedAt", label: "訂閱日期" },
  { key: "toTarget", label: "距目標價" },
  { key: "changePct", label: "今日漲跌" },
  { key: "sinceAdded", label: "訂閱後漲跌" },
  { key: "yield", label: "殖利率" },
  { key: "pe", label: "本益比" },
  { key: "code", label: "代號" },
];

/** 訂閱後漲跌幅（%） */
function sinceAdded(s: Subscription): number | null {
  const close = s.quote?.close;
  if (!close || !s.addedPrice) return null;
  return Math.round(((close - s.addedPrice) / s.addedPrice) * 10000) / 100;
}

/** 現價距離目標價（%）；≤ 0 代表已到目標價 */
function toTarget(s: Subscription): number | null {
  const close = s.quote?.close;
  if (!close || !s.targetPrice) return null;
  return Math.round(((close - s.targetPrice) / s.targetPrice) * 10000) / 100;
}

const dateFmt = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });

export default function SubscriptionsView() {
  const watch = useWatchlist();
  const [query, setQuery] = useState("");
  const [onlyHit, setOnlyHit] = useState(false);
  const [sort, setSort] = useState<SortKey>("addedAt");
  const [newCode, setNewCode] = useState("");
  const [editing, setEditing] = useState<{ code: string; target: string; note: string; error?: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const hits = watch.items.filter((s) => (toTarget(s) ?? 1) <= 0);

  const rows = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = watch.items.filter((s) => {
      if (onlyHit && !((toTarget(s) ?? 1) <= 0)) return false;
      if (!q) return true;
      return s.code.includes(q) || s.name.toUpperCase().includes(q) || s.note.toUpperCase().includes(q);
    });
    const value = (s: Subscription): number | string | null => {
      switch (sort) {
        case "addedAt":
          return s.addedAt;
        case "code":
          return s.code;
        case "changePct":
          return s.quote?.changePct ?? null;
        case "sinceAdded":
          return sinceAdded(s);
        case "toTarget":
          return toTarget(s);
        case "yield":
          return s.quote?.yield ?? null;
        case "pe":
          return s.quote?.pe ?? null;
      }
    };
    // 距目標價、本益比、代號由小到大；其他由大到小；沒有資料的排最後
    const asc = sort === "toTarget" || sort === "pe" || sort === "code";
    return [...list].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va === null) return vb === null ? 0 : 1;
      if (vb === null) return -1;
      const cmp = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return asc ? cmp : -cmp;
    });
  }, [watch.items, query, onlyHit, sort]);

  const addCode = () => {
    const code = newCode.trim().toUpperCase();
    if (!/^[0-9][0-9A-Z]{3,5}$/.test(code)) return;
    void watch.add(code);
    setNewCode("");
  };

  const save = async () => {
    if (!editing) return;
    const target = editing.target.trim();
    const targetPrice = target === "" ? null : Number(target);
    if (targetPrice !== null && !(targetPrice > 0)) {
      setEditing({ ...editing, error: "目標價必須是大於 0 的數字" });
      return;
    }
    try {
      await watch.update(editing.code, { targetPrice, note: editing.note });
      setEditing(null);
    } catch (error) {
      setEditing({ ...editing, error: error instanceof Error ? error.message : String(error) });
    }
  };

  if (watch.status === "idle" || watch.status === "loading") {
    return <div className="h-64 animate-pulse rounded-xl border border-border bg-surface" aria-busy="true" />;
  }

  return (
    <div className="space-y-4">
      {watch.error && (
        <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          {watch.error}
          {watch.status === "error" && (
            <button type="button" onClick={() => void watch.reload()} className="ml-2 underline">
              重試
            </button>
          )}
        </p>
      )}

      {/* 摘要 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="訂閱股票" value={`${watch.items.length} 檔`} />
        <Tile label="已到目標價" value={`${hits.length} 檔`} highlight={hits.length > 0} />
        <Tile label="今日上漲" value={`${watch.items.filter((s) => (s.quote?.change ?? 0) > 0).length} 檔`} />
        <Tile label="今日下跌" value={`${watch.items.filter((s) => (s.quote?.change ?? 0) < 0).length} 檔`} />
      </div>

      {/* 工具列 */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">新增訂閱</span>
          <span className="flex gap-2">
            <input
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCode()}
              placeholder="股票代號，例如 2330"
              className="w-44 rounded-lg border border-border bg-surface-2 px-3 py-1.5 outline-none focus:border-accent"
            />
            <button type="button" onClick={addCode} className="rounded-lg bg-accent px-3 py-1.5 text-white">
              訂閱
            </button>
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">搜尋</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="代號、名稱或備註"
            className="w-48 rounded-lg border border-border bg-surface-2 px-3 py-1.5 outline-none focus:border-accent"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">排序</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-lg border border-border bg-surface-2 px-3 py-1.5"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-1.5">
          <input type="checkbox" checked={onlyHit} onChange={(e) => setOnlyHit(e.target.checked)} />
          <span className="text-muted">只看已到目標價</span>
        </label>
      </div>

      {watch.items.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
          還沒有訂閱任何股票。可以在上方輸入代號，或到
          <Link href="/screener" className="mx-1 text-accent underline">
            全市場選股
          </Link>
          點表格左側的星號，或在個股頁按「訂閱」。
        </div>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[1000px] text-sm">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 text-left font-normal">代號 / 名稱</th>
                <th className="px-3 py-2 text-right font-normal">收盤</th>
                <th className="px-3 py-2 text-right font-normal">今日漲跌</th>
                <th className="px-3 py-2 text-right font-normal">訂閱時價格</th>
                <th className="px-3 py-2 text-right font-normal">訂閱後漲跌</th>
                <th className="px-3 py-2 text-right font-normal">目標價</th>
                <th className="px-3 py-2 text-right font-normal">距目標價</th>
                <th className="px-3 py-2 text-right font-normal">本益比</th>
                <th className="px-3 py-2 text-right font-normal">殖利率</th>
                <th className="px-3 py-2 text-left font-normal">備註</th>
                <th className="px-3 py-2 text-right font-normal">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-border">
              {rows.map((s) => {
                const gap = toTarget(s);
                const since = sinceAdded(s);
                const isEditing = editing?.code === s.code;
                return (
                  <tr key={s.code} className={gap !== null && gap <= 0 ? "bg-warn-soft/40" : undefined}>
                    <td className="px-3 py-2">
                      <Link href={`/stock/${s.code}`} className="font-medium hover:text-accent hover:underline">
                        {s.code} {s.name}
                      </Link>
                      <div className="text-xs text-muted">
                        {s.market || "—"} · 訂閱於 {dateFmt.format(new Date(s.addedAt))}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">{fmtPrice(s.quote?.close)}</td>
                    <td className={`px-3 py-2 text-right ${trendClass(s.quote?.change)}`}>
                      {trendArrow(s.quote?.change)}
                      {fmtPct(s.quote?.changePct, 2)}
                    </td>
                    <td className="px-3 py-2 text-right">{fmtPrice(s.addedPrice)}</td>
                    <td className={`px-3 py-2 text-right ${trendClass(since)}`}>
                      {trendArrow(since)}
                      {fmtPct(since, 2)}
                    </td>
                    {isEditing ? (
                      <>
                        <td className="px-3 py-2 text-right">
                          <input
                            inputMode="decimal"
                            value={editing.target}
                            onChange={(e) => setEditing({ ...editing, target: e.target.value })}
                            onKeyDown={(e) => e.key === "Enter" && void save()}
                            aria-label={`${s.name} 目標價`}
                            placeholder="不設定"
                            className="w-24 rounded border border-border bg-surface-2 px-2 py-1 text-right outline-none focus:border-accent"
                            autoFocus
                          />
                        </td>
                        <td className="px-3 py-2" />
                        <td className="px-3 py-2" />
                        <td className="px-3 py-2" />
                        <td className="px-3 py-2">
                          <input
                            value={editing.note}
                            maxLength={200}
                            onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                            onKeyDown={(e) => e.key === "Enter" && void save()}
                            aria-label={`${s.name} 備註`}
                            placeholder="例如：等法說會後再看"
                            className="w-full min-w-48 rounded border border-border bg-surface-2 px-2 py-1 outline-none focus:border-accent"
                          />
                          {editing.error && <p className="mt-1 text-xs text-warn">{editing.error}</p>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <button type="button" onClick={() => void save()} className="rounded bg-accent px-2 py-1 text-xs text-white">
                            儲存
                          </button>
                          <button type="button" onClick={() => setEditing(null)} className="ml-1 rounded px-2 py-1 text-xs text-muted hover:text-foreground">
                            取消
                          </button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2 text-right">{fmtPrice(s.targetPrice)}</td>
                        <td className="px-3 py-2 text-right">
                          {gap === null ? (
                            <span className="text-muted">—</span>
                          ) : gap <= 0 ? (
                            <span className="rounded bg-warn-soft px-1.5 py-0.5 text-xs font-medium text-warn">✓ 已到目標價</span>
                          ) : (
                            <span>還差 {fmtPct(gap, 1, false)}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">{fmtNum(s.quote?.pe)}</td>
                        <td className="px-3 py-2 text-right">{s.quote?.yield != null ? `${fmtNum(s.quote.yield)}%` : "—"}</td>
                        <td className="max-w-64 px-3 py-2 text-muted">
                          <span className="line-clamp-2" title={s.note}>
                            {s.note || "—"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {confirmRemove === s.code ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  void watch.remove(s.code);
                                  setConfirmRemove(null);
                                }}
                                className="rounded bg-up px-2 py-1 text-xs text-white"
                              >
                                確定取消訂閱
                              </button>
                              <button type="button" onClick={() => setConfirmRemove(null)} className="ml-1 px-2 py-1 text-xs text-muted">
                                保留
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditing({ code: s.code, target: s.targetPrice?.toString() ?? "", note: s.note })
                                }
                                disabled={!s.market}
                                className="rounded border border-border px-2 py-1 text-xs hover:border-accent disabled:opacity-40"
                              >
                                編輯
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemove(s.code)}
                                aria-label={`取消訂閱 ${s.name}`}
                                className="ml-1 rounded px-2 py-1 text-xs text-muted hover:text-up"
                              >
                                取消訂閱
                              </button>
                            </>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-6 text-center text-sm text-muted">沒有符合條件的訂閱。</p>}
        </div>
      )}

      <p className="text-xs text-muted">
        訂閱資料存在伺服器的 MongoDB，以這個瀏覽器的 cookie 識別身分；清除 cookie 或換瀏覽器會看不到原本的訂閱。
        「訂閱時價格」是訂閱當天的收盤價；目標價可參考個股頁的「進場價評估」。
      </p>
    </div>
  );
}

function Tile({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${highlight ? "border-warn bg-warn-soft" : "border-border bg-surface"}`}>
      <div className="text-xs text-muted">{label}</div>
      <div className={`tabular mt-1 text-lg font-semibold ${highlight ? "text-warn" : ""}`}>{value}</div>
    </div>
  );
}
