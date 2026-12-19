// API Route 共用：讀取 JSON 與把錯誤轉成回應
import { AiError } from "@/lib/ai/providers";
import { AlertError } from "@/lib/alerts";
import { StockNotFoundError } from "@/lib/analysis/report";
import { NoAiKeyError, NoNotifyError } from "@/lib/integrations";
import { NotifyError } from "@/lib/notify";

export class BadRequest extends Error {}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // 落到下方錯誤
  }
  throw new BadRequest("請求內容必須是 JSON 物件");
}

export function stockCode(value: unknown): string {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!/^[0-9A-Z]{4,6}$/.test(code)) throw new BadRequest("股票代號格式錯誤");
  return code;
}

export function apiError(error: unknown, scope: string) {
  if (error instanceof NoAiKeyError || error instanceof NoNotifyError) {
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof AiError || error instanceof NotifyError || error instanceof AlertError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof BadRequest) return Response.json({ error: error.message }, { status: 400 });
  if (error instanceof StockNotFoundError) return Response.json({ error: error.message }, { status: 404 });
  console.error(`[${scope}]`, error);
  return Response.json({ error: "服務暫時無法使用，請稍後再試" }, { status: 500 });
}
