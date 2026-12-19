import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import NavLinks from "./NavLinks";

/** 頁首：已登入顯示主選單、會員名稱與登出；未登入顯示登入／註冊 */
export default async function UserMenu() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <div className="ml-auto flex items-center gap-1 text-sm">
        <Link href="/login" className="px-3 py-1.5 text-nav-muted hover:text-nav-fg">
          登入
        </Link>
        <Link href="/register" className="rounded-md border border-nav-muted/50 px-3 py-1 text-nav-fg hover:border-nav-fg">
          註冊
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-1 items-stretch justify-between self-stretch">
      <NavLinks />
      <div className="flex items-center gap-1 text-sm">
        <Link
          href="/account"
          className="hidden max-w-40 truncate px-2 text-nav-muted hover:text-nav-fg md:inline"
          title={`${user.email}（會員資料）`}
        >
          {user.name}
        </Link>
        <span aria-hidden className="hidden h-4 w-px bg-nav-line md:block" />
        {/* 一般表單送出：登出後整頁重新載入，清除前端暫存資料 */}
        <form action="/api/auth/logout" method="post">
          <button type="submit" className="px-2 py-1.5 text-nav-muted hover:text-nav-fg">
            登出
          </button>
        </form>
      </div>
    </div>
  );
}
