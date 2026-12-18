import { requireApiUser } from "@/lib/auth/session";
import { addSubscriptions, listSubscriptions, SubscriptionError } from "@/lib/subscriptions";
import { errorResponse, readJson } from "./user";

// 需要登入。訂閱資料以會員 ID 區分，每位會員只能存取自己的訂閱。
// GET  /api/subscriptions          → 目前會員的訂閱清單（附最新行情）
// POST /api/subscriptions          → 訂閱：{ code, targetPrice?, note? } 或 { codes: ["2330", ...] }

export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    return Response.json({ items: await listSubscriptions(user.id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const body = await readJson(request);
    let items: { code: string; targetPrice?: unknown; note?: unknown }[];
    if (Array.isArray(body.codes)) {
      if (body.codes.length > 200 || body.codes.some((c) => typeof c !== "string")) {
        throw new SubscriptionError("codes 必須是股票代號陣列", 400);
      }
      items = (body.codes as string[]).map((code) => ({ code }));
    } else if (typeof body.code === "string") {
      items = [{ code: body.code, targetPrice: body.targetPrice, note: body.note }];
    } else {
      throw new SubscriptionError("請提供 code 或 codes", 400);
    }
    const added = await addSubscriptions(user.id, items);
    return Response.json({ added, items: await listSubscriptions(user.id) }, { status: added > 0 ? 201 : 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
