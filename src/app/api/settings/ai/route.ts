import { apiError, BadRequest, readBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { deleteAiKey, getIntegrationStatus, saveAiKey } from "@/lib/integrations";

// 使用者自己的 AI API key（Gemini / Claude）
// GET    → 目前設定（只含供應商、模型與金鑰末四碼）
// PUT    → { provider, apiKey?, model? }：實際呼叫一次驗證後加密儲存；apiKey 省略表示只換模型
// DELETE → 刪除金鑰

export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    return Response.json((await getIntegrationStatus(user.id)).ai);
  } catch (error) {
    return apiError(error, "settings/ai");
  }
}

export async function PUT(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const body = await readBody(request);
    if (body.provider !== "gemini" && body.provider !== "claude") throw new BadRequest("請選擇 Gemini 或 Claude");
    const apiKey = typeof body.apiKey === "string" ? body.apiKey : null;
    const model = typeof body.model === "string" ? body.model : undefined;
    return Response.json((await saveAiKey(user.id, body.provider, apiKey, model)).ai);
  } catch (error) {
    return apiError(error, "settings/ai");
  }
}

export async function DELETE() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    await deleteAiKey(user.id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error, "settings/ai");
  }
}
