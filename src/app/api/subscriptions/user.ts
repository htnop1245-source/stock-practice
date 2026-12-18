import { SubscriptionError } from "@/lib/subscriptions";

export function errorResponse(error: unknown) {
  if (error instanceof SubscriptionError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error("[subscriptions]", error);
  return Response.json({ error: "訂閱資料暫時無法存取，請稍後再試" }, { status: 500 });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // 落到下方錯誤
  }
  throw new SubscriptionError("請求內容必須是 JSON 物件", 400);
}
