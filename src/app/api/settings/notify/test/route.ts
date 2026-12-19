import { apiError } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { sendTestNotification } from "@/lib/integrations";

// POST /api/settings/notify/test → 用已儲存的通知管道發一則測試訊息
export async function POST() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    await sendTestNotification(user.id);
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error, "settings/notify/test");
  }
}
