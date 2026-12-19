import { NextResponse, type NextRequest } from "next/server";

// 登入檢查第一道關卡（Next.js 16 的 Proxy，前身為 Middleware）。
// 這裡只檢查「有沒有 session cookie」這種快速的樂觀判斷，不查資料庫；
// session 是否真的有效，由 (app)/layout.tsx 與各 API 的 requireUser / requireApiUser 到 MongoDB 確認。

const SESSION_COOKIE = "sp_session";
// "/" 是介紹服務的 landing page，不需登入
const PUBLIC_PATHS = ["/", "/login", "/register", "/api/auth/logout"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return Response.json({ error: "請先登入" }, { status: 401 });
  }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // 不攔截靜態檔案與圖片
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
