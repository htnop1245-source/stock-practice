import { apiError } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { deleteAlert } from "@/lib/alerts";

// DELETE /api/alerts/:id → 刪除自己的到價通知
export async function DELETE(_request: Request, ctx: RouteContext<"/api/alerts/[id]">) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const { id } = await ctx.params;
    await deleteAlert(user.id, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error, "alerts");
  }
}
