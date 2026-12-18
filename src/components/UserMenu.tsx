import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import SubscriptionsNavLink from "./SubscriptionsNavLink";

/** 頁首右側：已登入顯示訂閱、會員名稱與登出；未登入顯示登入／註冊 */
export default async function UserMenu() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <div className="ml-auto flex items-center gap-2 text-sm">
        <Link href="/login" className="rounded-lg px-3 py-1.5 text-muted hover:text-foreground">
          登入
        </Link>
        <Link href="/register" className="rounded-lg bg-accent px-3 py-1.5 text-white">
          註冊
        </Link>
      </div>
    );
  }
  return (
    <div className="ml-auto flex items-center gap-3 text-sm">
      <SubscriptionsNavLink />
      <Link
        href="/account"
        className="hidden max-w-40 truncate text-muted hover:text-foreground hover:underline md:inline"
        title={`${user.email}（會員資料）`}
      >
        {user.name}
      </Link>
      {/* 一般表單送出：登出後整頁重新載入，清除前端暫存資料 */}
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="rounded-lg px-2 py-1.5 text-muted hover:text-foreground">
          登出
        </button>
      </form>
    </div>
  );
}
