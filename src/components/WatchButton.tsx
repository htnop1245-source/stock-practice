"use client";

import Link from "next/link";
import StarIcon from "./StarIcon";
import { useWatchlist } from "./useWatchlist";

/** 個股頁的訂閱按鈕 */
export default function WatchButton({ code, name }: { code: string; name: string }) {
  const { has, toggle, status, error } = useWatchlist();
  const on = has(code);
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        {on && (
          <Link href="/subscriptions" className="text-xs text-muted hover:text-foreground hover:underline">
            設定目標價
          </Link>
        )}
        <button
          type="button"
          onClick={() => toggle(code, name)}
          disabled={status === "loading" || status === "idle"}
          aria-pressed={on}
          className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm disabled:opacity-50 ${
            on ? "border-warn/50 text-warn" : "border-border-strong text-foreground hover:border-foreground"
          }`}
        >
          <StarIcon filled={on} />
          {on ? "已訂閱" : "訂閱"}
          <span className="sr-only">{name}</span>
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-warn">
          {error}
        </p>
      )}
    </div>
  );
}
