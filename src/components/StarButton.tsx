"use client";

import { useWatchlist } from "./useWatchlist";

/** 小型訂閱星號（表格內使用） */
export default function StarButton({ code, name }: { code: string; name: string }) {
  const { has, toggle } = useWatchlist();
  const on = has(code);
  return (
    <button
      type="button"
      onClick={() => toggle(code, name)}
      aria-pressed={on}
      aria-label={on ? `取消訂閱 ${name}` : `訂閱 ${name}`}
      className={on ? "text-warn" : "text-muted hover:text-foreground"}
    >
      {on ? "★" : "☆"}
    </button>
  );
}
