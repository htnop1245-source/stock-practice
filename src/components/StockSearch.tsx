"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { StockSearchHit } from "@/app/api/stocks/search/route";
import { fmtPct, fmtPrice, trendClass } from "./format";
import StarButton from "./StarButton";

const CODE_RE = /^[0-9][0-9A-Z]{3,5}$/;

/**
 * 股票搜尋欄：輸入代號或名稱，即時顯示符合的股票。
 * 預設選取後開啟個股分析頁；傳入 onPick 時改為回傳選到的股票（例如 AI 工具頁選股）。
 */
export default function StockSearch({
  onPick,
  placeholder = "搜尋個股：輸入代號或名稱，例如 2330、台積電",
}: {
  onPick?: (code: string, name: string) => void;
  placeholder?: string;
} = {}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<StockSearchHit[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // 停止輸入 200ms 後才查詢；新的查詢會取消上一個還沒回來的請求
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setStatus("loading");
      try {
        const res = await fetch(`/api/stocks/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        setItems(body.items);
        setActive(0);
        setStatus("done");
      } catch {
        if (!ctrl.signal.aborted) setStatus("error");
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  // 點搜尋框以外的地方時收起建議清單
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const go = (code: string) => {
    setOpen(false);
    if (onPick) {
      onPick(code, items.find((s) => s.code === code)?.name ?? code);
      setQuery("");
      return;
    }
    router.push(`/stock/${code}`);
  };

  const hasQuery = query.trim() !== "";
  const shown = hasQuery ? items : [];
  const showList = open && hasQuery && status !== "idle";

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && shown.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % shown.length);
    } else if (e.key === "ArrowUp" && shown.length > 0) {
      e.preventDefault();
      setActive((i) => (i - 1 + shown.length) % shown.length);
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const typed = query.trim().toUpperCase();
      if (shown[active]) go(shown[active].code);
      // 清單只有上市、上櫃；輸入其他代號（例如興櫃）時直接開啟個股頁
      else if (CODE_RE.test(typed)) go(typed);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <label htmlFor={`${listId}-input`} className="sr-only">
        搜尋股票
      </label>
      <div className="flex items-center gap-2.5 rounded-md border border-border-strong bg-surface px-3.5 py-2.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="9" cy="9" r="6" />
          <path d="m14 14 4 4" strokeLinecap="round" />
        </svg>
        <input
          id={`${listId}-input`}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && shown[active] ? `${listId}-${shown[active].code}` : undefined}
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted"
        />
        {status === "loading" && <span className="shrink-0 text-xs text-muted">搜尋中…</span>}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-96 w-full overflow-y-auto rounded-md border border-border-strong bg-surface py-1 shadow-md"
        >
          {shown.map((s, i) => (
            <li
              key={s.code}
              id={`${listId}-${s.code}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(s.code)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm ${
                i === active ? "bg-surface-2" : ""
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="tabular font-medium">{s.code}</span>
                <span className="truncate">{s.name}</span>
                {s.market === "上櫃" && <span className="rounded-sm border border-border px-1 text-[10px] text-muted">櫃</span>}
                <span className="hidden truncate text-xs text-muted sm:inline">{s.industry}</span>
              </span>
              <span className="tabular flex shrink-0 items-center gap-3">
                <span>{fmtPrice(s.close)}</span>
                <span className={`w-16 text-right ${trendClass(s.changePct)}`}>{fmtPct(s.changePct, 2)}</span>
                <span onClick={(e) => e.stopPropagation()}>
                  <StarButton code={s.code} name={s.name} />
                </span>
              </span>
            </li>
          ))}
          {status === "done" && shown.length === 0 && (
            <li className="px-4 py-3 text-sm text-muted">
              找不到符合「{query.trim()}」的上市、上櫃股票
              {CODE_RE.test(query.trim().toUpperCase()) ? "，按 Enter 直接查詢這個代號" : ""}
            </li>
          )}
          {status === "error" && <li className="px-4 py-3 text-sm text-warn">搜尋暫時無法使用，請稍後再試</li>}
        </ul>
      )}
    </div>
  );
}
