"use client";

import { useState } from "react";
import type { BranchRow, BrokerPeriod } from "@/lib/analysis/brokers";
import type { BranchProfile } from "@/lib/analysis/brokerStyles";
import { fmtNum, fmtPct } from "./format";

// 券商分點進出：切換區間，左右並列買超、賣超前 15 名，長條代表買賣超張數。
export default function BrokerFlow({ periods }: { periods: BrokerPeriod[] }) {
  const [active, setActive] = useState(() => Math.min(1, periods.length - 1)); // 預設近 5 日
  const p = periods[active];
  if (!p) return null;
  const maxAbs = Math.max(1, ...p.buys.map((r) => r.net), ...p.sells.map((r) => -r.net));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="區間" className="flex flex-wrap gap-1.5">
          {periods.map((x, i) => (
            <button
              key={x.days}
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`rounded-md border px-3 py-1 text-sm transition-colors ${
                i === active
                  ? "border-accent bg-accent text-white"
                  : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
              }`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">資料日期 {p.updated ?? "—"} · 單位：張</span>
      </div>

      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["籌碼集中度", p.concentrationPct !== null ? fmtPct(p.concentrationPct) : "—", p.concentrationPct !== null ? (p.concentrationPct > 0 ? "text-up" : p.concentrationPct < 0 ? "text-down" : "") : ""],
          ["主力平均買超成本", p.avgBuyCost !== null ? fmtNum(p.avgBuyCost, 2) : "—", ""],
          ["外資券商買賣超", signed(p.foreignNet), tone(p.foreignNet)],
          ["官股券商買賣超", signed(p.govNet), tone(p.govNet)],
        ].map(([label, value, cls]) => (
          <div key={label} className="rounded-lg bg-surface-2 px-3 py-2">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className={`tabular mt-0.5 font-semibold ${cls}`}>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <Side title="買超前 15 名" rows={p.buys} total={p.totalBuy} maxAbs={maxAbs} side="buy" />
        <Side title="賣超前 15 名" rows={p.sells} total={p.totalSell} maxAbs={maxAbs} side="sell" />
      </div>

      <details className="mt-4 text-xs text-muted">
        <summary className="cursor-pointer hover:text-foreground">分點風格怎麼判斷？</summary>
        <p className="mt-2">依「該分點在這檔股票」近 60 個交易日的每日買賣紀錄判斷（滑鼠移到標籤上可看依據），只判斷近 1、5 日買賣超前 10 名：</p>
        <ul className="mt-1.5 space-y-1">
          {LEGEND.map(([label, cls, desc]) => (
            <li key={label} className="flex gap-2">
              <span className={`shrink-0 rounded px-1 text-[10px] ${cls}`}>{label}</span>
              <span>{desc}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

const LEGEND: [string, string, string][] = [
  ["隔日沖", "bg-warn-soft text-warn", "明顯買超後，隔天就賣出六成以上（至少 3 次、比例過半）；它們大買的隔天容易有賣壓"],
  ["當日沖", "bg-surface-2 text-foreground ring-1 ring-border", "同一天買進又賣出佔成交量 75% 以上，不留倉位"],
  ["短線", "bg-surface-2 text-muted", "買超後 5 個交易日內多半賣出一半以上，或買賣方向經常切換"],
  ["長線(買)", "bg-up-soft text-up", "60 日買賣方向一致、持續累積部位"],
  ["長線(賣)", "bg-down-soft text-down", "60 日持續賣出、調節部位"],
];

function StyleBadge({ profile }: { profile: BranchProfile }) {
  if (profile.style === "不明顯") return null;
  const label = profile.style === "長線" ? (profile.bias > 0 ? "長線(買)" : "長線(賣)") : profile.style;
  const cls = LEGEND.find(([l]) => l === label)?.[1] ?? "bg-surface-2 text-muted";
  return (
    <span className={`ml-1 rounded px-1 text-[10px] ${cls}`} title={profile.note}>
      {label}
    </span>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${fmtNum(n, 0)}`;
const tone = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "");

function Side({ title, rows, total, maxAbs, side }: { title: string; rows: BranchRow[]; total: number | null; maxAbs: number; side: "buy" | "sell" }) {
  const bar = side === "buy" ? "bg-up/70" : "bg-down/70";
  const text = side === "buy" ? "text-up" : "text-down";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {total !== null && <span className={`tabular text-xs ${text}`}>合計 {fmtNum(total, 0)} 張</span>}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">沒有資料</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-1 pr-2 font-normal">分點</th>
              <th className="py-1 pr-2 text-right font-normal">買進</th>
              <th className="py-1 pr-2 text-right font-normal">賣出</th>
              <th className="w-[38%] py-1 text-right font-normal">{side === "buy" ? "買超" : "賣超"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-b border-border/60 last:border-0">
                <td className="max-w-0 truncate py-1 pr-2">
                  {r.link ? (
                    <a href={r.link} target="_blank" rel="noopener noreferrer" className="hover:underline" title={`${r.name}：查看分點明細（富邦證券）`}>
                      {r.name}
                    </a>
                  ) : (
                    r.name
                  )}
                  {r.foreign && <span className="ml-1 rounded bg-surface-2 px-1 text-[10px] text-muted">外資</span>}
                  {r.gov && <span className="ml-1 rounded bg-surface-2 px-1 text-[10px] text-muted">官股</span>}
                  {r.profile && <StyleBadge profile={r.profile} />}
                </td>
                <td className="tabular py-1 pr-2 text-right text-muted">{fmtNum(r.buy, 0)}</td>
                <td className="tabular py-1 pr-2 text-right text-muted">{fmtNum(r.sell, 0)}</td>
                <td className="py-1">
                  <div className="flex items-center justify-end gap-2">
                    <div className="hidden h-1.5 flex-1 justify-end overflow-hidden rounded-full sm:flex" aria-hidden>
                      <div className={`h-full rounded-full ${bar}`} style={{ width: `${(Math.abs(r.net) / maxAbs) * 100}%` }} />
                    </div>
                    <span className={`tabular w-16 shrink-0 text-right ${text}`}>{fmtNum(Math.abs(r.net), 0)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
