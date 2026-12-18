import { requireApiUser } from "@/lib/auth/session";
import { getScreenerData } from "@/lib/analysis/screener";

// GET /api/stocks：全部上市股票的行情、本益比、殖利率、營收年增率（選股用）
export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;

  try {
    return Response.json(await getScreenerData());
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
