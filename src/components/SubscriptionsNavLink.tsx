"use client";

import Link from "next/link";
import { useWatchlist } from "./useWatchlist";

/** 頁首的「我的訂閱」連結，顯示目前訂閱數量 */
export default function SubscriptionsNavLink() {
  const { list, status } = useWatchlist();
  return (
    <Link
      href="/subscriptions"
      className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent"
    >
      <span aria-hidden className="text-warn">
        ★
      </span>
      我的訂閱
      {status === "ready" && (
        <span className="tabular rounded-full bg-surface-2 px-1.5 text-xs text-muted">{list.length}</span>
      )}
    </Link>
  );
}
