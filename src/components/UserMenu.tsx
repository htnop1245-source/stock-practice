import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import NavLinks from "./NavLinks";

/** 頁首：已登入顯示主選單（含會員名稱與登出）；未登入顯示登入／註冊 */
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
  return <NavLinks userName={user.name} email={user.email} />;
}
