import { deleteSession } from "@/lib/auth/session";

// POST /api/auth/logout → 刪除 session 後整頁導向登入頁
// （用一般表單送出、整頁重新載入，確保前端暫存的訂閱等資料一併清除）
export async function POST(request: Request) {
  await deleteSession();
  return Response.redirect(new URL("/login", request.url), 303);
}
