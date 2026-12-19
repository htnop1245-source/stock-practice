"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useWatchlist } from "./useWatchlist";

const LINKS = [
  { href: "/dashboard", label: "總覽" },
  { href: "/screener", label: "全市場選股" },
  { href: "/subscriptions", label: "我的訂閱" },
  { href: "/ai", label: "AI 工具" },
  { href: "/settings", label: "設定" },
];

/**
 * 頁首主選單（響應式）：
 * - 寬螢幕（lg 以上）：橫向連結，目前所在頁面以底線標示，右側顯示會員名稱與登出
 * - 手機與平板：右上角「選單」按鈕，展開下拉清單
 */
export default function NavLinks({ userName, email }: { userName: string; email: string }) {
  const pathname = usePathname();
  const { list, status } = useWatchlist();
  const [open, setOpen] = useState(false);
  const count = status === "ready" && list.length > 0 ? list.length : null;

  // 換頁時收起選單
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 路徑改變時同步收起選單
    setOpen(false);
  }, [pathname]);

  // 按 Esc 收起
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const logout = (
    // 一般表單送出：登出後整頁重新載入，清除前端暫存資料
    <form action="/api/auth/logout" method="post">
      <button type="submit" className="px-2 py-1.5 text-nav-muted hover:text-nav-fg">
        登出
      </button>
    </form>
  );

  return (
    <div className="flex flex-1 items-stretch justify-between self-stretch">
      {/* 寬螢幕 */}
      <nav aria-label="主選單" className="hidden h-full items-stretch gap-1 text-sm lg:flex">
        {LINKS.map((l) => {
          const active = pathname.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 transition-colors ${
                active ? "border-nav-fg text-nav-fg" : "border-transparent text-nav-muted hover:text-nav-fg"
              }`}
            >
              {l.label}
              {l.href === "/subscriptions" && count && (
                <span className="tabular rounded-sm bg-nav-line px-1 text-[11px] text-nav-fg">{count}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="hidden items-center gap-1 text-sm lg:flex">
        <Link href="/account" className="max-w-40 truncate px-2 text-nav-muted hover:text-nav-fg" title={`${email}（會員資料）`}>
          {userName}
        </Link>
        <span aria-hidden className="h-4 w-px bg-nav-line" />
        {logout}
      </div>

      {/* 手機與平板 */}
      <div className="ml-auto flex items-center lg:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-nav-fg hover:bg-nav-line"
        >
          <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            {open ? <path d="M5 5l10 10M15 5 5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
          </svg>
          選單
        </button>
      </div>
      {open && (
        <>
          <div className="fixed inset-0 top-12 z-30 bg-black/30 lg:hidden" aria-hidden onClick={() => setOpen(false)} />
          <nav
            id="mobile-menu"
            aria-label="主選單"
            className="absolute inset-x-0 top-12 z-40 border-t border-nav-line bg-nav px-4 pb-4 shadow-lg lg:hidden"
          >
            <ul className="divide-y divide-nav-line">
              {LINKS.map((l) => {
                const active = pathname.startsWith(l.href);
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center justify-between py-3 text-base ${active ? "font-semibold text-nav-fg" : "text-nav-muted"}`}
                    >
                      {l.label}
                      {l.href === "/subscriptions" && count && (
                        <span className="tabular rounded-sm bg-nav-line px-1.5 text-xs text-nav-fg">{count}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex items-center justify-between border-t border-nav-line pt-3 text-sm">
              <Link href="/account" className="truncate text-nav-muted hover:text-nav-fg">
                {userName}
                <span className="ml-2 text-xs">會員資料</span>
              </Link>
              {logout}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
