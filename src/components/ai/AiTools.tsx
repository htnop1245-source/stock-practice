"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PriceAlerts, { type AlertPreset } from "../PriceAlerts";
import StockSearch from "../StockSearch";
import { useWatchlist } from "../useWatchlist";
import AiChat from "./AiChat";
import AiResultPanel from "./AiResultPanel";
import { api, BTN_PRIMARY } from "./shared";

export type ToolKey = "report" | "chat" | "news" | "alert";

export const TOOLS: { key: ToolKey; title: string; desc: string; needs: "ai" | "notify" }[] = [
  { key: "report", title: "AI 研究報告", desc: "結論、亮點、風險、趨勢與進出場策略", needs: "ai" },
  { key: "chat", title: "AI 問答", desc: "針對這檔股票直接提問", needs: "ai" },
  { key: "news", title: "AI 新聞摘要", desc: "近 7 天新聞重點與利多利空", needs: "ai" },
  { key: "alert", title: "到價通知", desc: "到價時傳到你的 Telegram / Discord", needs: "notify" },
];

type Entry = {
  close: number;
  entry1: number | null;
  entry2: number | null;
  stopLoss: number | null;
  trailingStop: number | null;
  exit1: number | null;
  exit2: number | null;
};

function presetsOf(e: Entry): AlertPreset[] {
  return (
    [
      ["第一批進場", e.entry1, "below"],
      ["第二批進場", e.entry2, "below"],
      ["停損", e.stopLoss, "below"],
      ["移動停利", e.trailingStop, "below"],
      ["第一停利", e.exit1, "above"],
      ["第二停利", e.exit2, "above"],
    ] as const
  )
    .filter(([, p]) => p !== null)
    .map(([label, price, direction]) => ({ label, price: price!, direction }));
}

/** 到價通知需要現價與進出場價，選股後才向 API 讀取 */
function AlertTool({ code, hasNotify }: { code: string; hasNotify: boolean }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api<Entry>(`/api/stocks/${code}?section=entry`)
      .then((e) => alive && setEntry(e))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [code]);
  if (failed) return <PriceAlerts code={code} close={0} hasNotify={hasNotify} presets={[]} />;
  if (!entry) return <p className="text-sm text-muted">讀取進出場價中…</p>;
  return <PriceAlerts code={code} close={entry.close} hasNotify={hasNotify} presets={presetsOf(entry)} />;
}

/** 工具切換按鈕列（AI 工具頁與個股頁共用） */
export function ToolTabs({ tool, onChange, hasAi, hasNotify }: { tool: ToolKey; onChange: (t: ToolKey) => void; hasAi: boolean; hasNotify: boolean }) {
  return (
    <div role="tablist" aria-label="AI 工具" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {TOOLS.map((t) => {
        const ready = t.needs === "ai" ? hasAi : hasNotify;
        const active = tool === t.key;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            className={`rounded-lg border px-3 py-2.5 text-left transition-colors sm:px-4 sm:py-3 ${
              active ? "border-accent bg-accent/5 ring-1 ring-accent" : "border-border hover:border-border-strong"
            }`}
          >
            <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="whitespace-nowrap text-sm font-semibold sm:text-base">{t.title}</span>
              {!ready && <span className="shrink-0 whitespace-nowrap rounded-sm bg-warn-soft px-1.5 text-[10px] text-warn">需設定</span>}
            </span>
            <span className="mt-0.5 hidden text-xs text-muted sm:block">{t.desc}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 依目前工具顯示對應面板 */
export function ToolPanel({ tool, code, name, hasAi, hasNotify }: { tool: ToolKey; code: string; name: string; hasAi: boolean; hasNotify: boolean }) {
  if (tool === "report") {
    return (
      <AiResultPanel
        key={`r-${code}`}
        kind="report"
        code={code}
        hasKey={hasAi}
        actionLabel={`產生${name}研究報告`}
        intro="約需 20～60 秒，6 小時內重看不另外計費"
        waitHint="AI 撰寫報告中，約需 20～60 秒…"
      />
    );
  }
  if (tool === "news") {
    return (
      <AiResultPanel
        key={`n-${code}`}
        kind="news"
        code={code}
        hasKey={hasAi}
        actionLabel={`摘要${name}近 7 天新聞`}
        intro="約需 10～30 秒，3 小時內重看不另外計費"
        waitHint="AI 整理新聞中，約需 10～30 秒…"
      />
    );
  }
  if (tool === "chat") return <AiChat key={`c-${code}`} code={code} name={name} hasKey={hasAi} />;
  return <AlertTool key={`a-${code}`} code={code} hasNotify={hasNotify} />;
}

/** AI 工具頁：先選股票，再選要使用的工具 */
export default function AiTools({ hasAi, hasNotify, aiLabel }: { hasAi: boolean; hasNotify: boolean; aiLabel: string | null }) {
  const [stock, setStock] = useState<{ code: string; name: string } | null>(null);
  const [tool, setTool] = useState<ToolKey>("report");
  const { items } = useWatchlist();

  return (
    <div className="space-y-5">
      {/* 設定狀態 */}
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { ok: hasAi, label: "AI API key", value: hasAi ? aiLabel : "尚未設定：AI 研究報告、問答、新聞摘要需要", hash: "#ai" },
          { ok: hasNotify, label: "通知管道", value: hasNotify ? "已設定" : "尚未設定：到價通知需要", hash: "#notify" },
        ].map((s) => (
          <div key={s.label} className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${s.ok ? "border-border" : "border-warn/40 bg-warn-soft"}`}>
            <div>
              <div className="font-medium">
                <span className={s.ok ? "text-down" : "text-warn"} aria-hidden>{s.ok ? "● " : "○ "}</span>
                {s.label}
              </div>
              <div className="text-xs text-muted">{s.value}</div>
            </div>
            <Link href={`/settings${s.hash}`} className={s.ok ? "text-xs text-accent hover:underline" : BTN_PRIMARY}>
              {s.ok ? "變更" : "前往設定"}
            </Link>
          </div>
        ))}
      </div>

      {/* 步驟一：選股票 */}
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="mb-3 font-semibold">
          <span className="tabular mr-2 text-muted">1</span>選擇股票
        </h2>
        <StockSearch onPick={(code, name) => setStock({ code, name })} placeholder="輸入代號或名稱，例如 2330、台積電" />
        {items.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted">我的訂閱：</span>
            {items.slice(0, 12).map((s) => (
              <button
                key={s.code}
                type="button"
                onClick={() => setStock({ code: s.code, name: s.name })}
                className={`rounded-full border px-2.5 py-1 transition-colors ${
                  stock?.code === s.code ? "border-accent bg-accent text-white" : "border-border hover:border-border-strong"
                }`}
              >
                {s.name} <span className="tabular">{s.code}</span>
              </button>
            ))}
          </div>
        )}
        {stock && (
          <p className="mt-3 text-sm">
            目前選擇：<b>{stock.name}</b> <span className="tabular text-muted">{stock.code}</span>
            <Link href={`/stock/${stock.code}`} className="ml-3 text-xs text-accent hover:underline">
              看完整分析
            </Link>
          </p>
        )}
      </section>

      {/* 步驟二：選工具並執行 */}
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="mb-3 font-semibold">
          <span className="tabular mr-2 text-muted">2</span>選擇工具
        </h2>
        <ToolTabs tool={tool} onChange={setTool} hasAi={hasAi} hasNotify={hasNotify} />
        <div className="mt-5">
          {stock ? (
            <ToolPanel tool={tool} code={stock.code} name={stock.name} hasAi={hasAi} hasNotify={hasNotify} />
          ) : (
            <p className="rounded-lg bg-surface-2 px-4 py-6 text-center text-sm text-muted">請先在上方選擇一檔股票</p>
          )}
        </div>
      </section>
    </div>
  );
}
