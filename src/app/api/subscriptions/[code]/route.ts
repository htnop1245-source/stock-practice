import { requireApiUser } from "@/lib/auth/session";
import { isValidCode, removeSubscription, updateSubscription } from "@/lib/subscriptions";
import { errorResponse, readJson } from "../user";

// 需要登入。
// PATCH  /api/subscriptions/2330  → 修改目標價或備註：{ targetPrice?, note? }
// DELETE /api/subscriptions/2330  → 取消訂閱

async function target(ctx: RouteContext<"/api/subscriptions/[code]">) {
  const code = (await ctx.params).code.toUpperCase();
  return isValidCode(code) ? code : null;
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/subscriptions/[code]">) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const code = await target(ctx);
    if (!code) return Response.json({ error: "股票代號格式錯誤" }, { status: 400 });
    await updateSubscription(user.id, code, await readJson(request));
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/subscriptions/[code]">) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const code = await target(ctx);
    if (!code) return Response.json({ error: "股票代號格式錯誤" }, { status: 400 });
    await removeSubscription(user.id, code);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
