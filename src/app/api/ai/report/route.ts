import { apiError, readBody, stockCode } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { generateStockReport, getCachedResult } from "@/lib/ai/features";
import { getAiConfig } from "@/lib/integrations";

// AI 個股研究報告（使用使用者自己的 AI API key）
// GET  ?code=2330           → 已產生過且未過期的結果（不呼叫 AI、不花額度）；沒有則回傳 null
// POST { code, force? }     → 產生（有未過期結果時直接回傳；force=true 重新產生）

export async function GET(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const code = stockCode(new URL(request.url).searchParams.get("code"));
    await getAiConfig(user.id); // 未設定金鑰時回 403，讓前端顯示設定提示
    return Response.json(await getCachedResult(user.id, "report", code));
  } catch (error) {
    return apiError(error, "ai/report");
  }
}

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const body = await readBody(request);
    return Response.json(await generateStockReport(user.id, stockCode(body.code), body.force === true));
  } catch (error) {
    return apiError(error, "ai/report");
  }
}
