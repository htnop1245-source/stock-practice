import { requireApiUser } from "@/lib/auth/session";
import { getSectorReport } from "@/lib/analysis/sectors";

// GET /api/sectors → 近一週族群分析與三種觀察建議（快取 30 分鐘）
export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;

  try {
    return Response.json(await getSectorReport());
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 });
  }
}
