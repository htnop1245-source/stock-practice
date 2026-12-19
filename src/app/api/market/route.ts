import { requireApiUser } from "@/lib/auth/session";
import { getMarketQuotes } from "@/lib/market/indices";

// GET /api/market：加權指數、櫃買指數、台指期近月的最新行情（伺服器快取 20 秒）
export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    return Response.json({ items: await getMarketQuotes() });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
