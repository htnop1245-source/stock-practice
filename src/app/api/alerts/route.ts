import { apiError, readBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { createAlert, listAlerts } from "@/lib/alerts";

// 到價通知（透過使用者自己的 Telegram / Discord 發送）
// GET  ?code=2330 → 列出（不帶 code 列出全部）
// POST { code, direction: "above" | "below", price, note? } → 建立

export async function GET(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const code = new URL(request.url).searchParams.get("code")?.toUpperCase() || undefined;
    return Response.json({ items: await listAlerts(user.id, code) });
  } catch (error) {
    return apiError(error, "alerts");
  }
}

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const body = await readBody(request);
    const item = await createAlert(user.id, { code: body.code, direction: body.direction, price: body.price, note: body.note });
    return Response.json(item, { status: 201 });
  } catch (error) {
    return apiError(error, "alerts");
  }
}
