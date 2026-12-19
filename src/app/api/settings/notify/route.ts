import { apiError, BadRequest, readBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { deleteNotify, getIntegrationStatus, saveNotify } from "@/lib/integrations";

// 使用者自己的通知管道（到價通知用）
// GET    → 目前設定（不含 token / webhook 本身）
// PUT    → { channel: "telegram", token, chatId } 或 { channel: "discord", webhook }：先發測試訊息，成功才儲存
// DELETE → 刪除

export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    return Response.json((await getIntegrationStatus(user.id)).notify);
  } catch (error) {
    return apiError(error, "settings/notify");
  }
}

export async function PUT(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const body = await readBody(request);
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    let status;
    if (body.channel === "telegram") {
      status = await saveNotify(user.id, { channel: "telegram", token: str(body.token), chatId: str(body.chatId) });
    } else if (body.channel === "discord") {
      status = await saveNotify(user.id, { channel: "discord", webhook: str(body.webhook) });
    } else {
      throw new BadRequest("請選擇 Telegram 或 Discord");
    }
    return Response.json(status.notify);
  } catch (error) {
    return apiError(error, "settings/notify");
  }
}

export async function DELETE() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    await deleteNotify(user.id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error, "settings/notify");
  }
}
