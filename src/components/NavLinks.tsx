"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWatchlist } from "./useWatchlist";

const LINKS = [
  { href: "/dashboard", label: "總覽" },
  { href: "/screener", label: "全市場選股" },
  { href: "/subscriptions", label: "我的訂閱" },
  { href: "/ai", label: "AI 工具" },
  { href: "/settings", label: "設定" },
];

/** 頁首主選單：目前所在頁面以底線標示；「我的訂閱」顯示關注檔數 */
export default function NavLinks() {
  const pathname = usePathname();
  const { list, status } = useWatchlist();
  return (
    <nav aria-label="主選單" className="flex h-full items-stretch gap-1 text-sm">
      {LINKS.map((l) => {
        const active = pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-1.5 border-b-2 px-3 transition-colors ${
              active ? "border-nav-fg text-nav-fg" : "border-transparent text-nav-muted hover:text-nav-fg"
            }`}
          >
            {l.label}
            {l.href === "/subscriptions" && status === "ready" && list.length > 0 && (
              <span className="tabular rounded-sm bg-nav-line px-1 text-[11px] text-nav-fg">{list.length}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
