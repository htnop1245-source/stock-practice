import { requireApiUser } from "@/lib/auth/session";
import { getScreenerData, type ScreenerRow } from "@/lib/analysis/screener";

// GET /api/stocks/search?q=台積 或 ?q=2330：依代號或名稱搜尋上市、上櫃股票，回傳最多 10 筆
// 只回傳少量欄位，首頁搜尋欄不必下載整份全市場資料。

export type StockSearchHit = Pick<ScreenerRow, "code" | "name" | "market" | "industry" | "close" | "changePct">;

const LIMIT = 10;

/** 越小越前面：代號完全相同 > 代號開頭 > 名稱開頭 > 名稱包含；同級依成交值（資料本身已排序） */
function rank(r: ScreenerRow, q: string): number {
  const code = r.code.toLowerCase();
  const name = r.name.toLowerCase();
  if (code === q || name === q) return 0;
  if (code.startsWith(q)) return 1;
  if (name.startsWith(q)) return 2;
  if (name.includes(q)) return 3;
  return -1;
}

export async function GET(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 30);
  if (!q) return Response.json({ items: [] });

  try {
    const { rows } = await getScreenerData();
    const items: StockSearchHit[] = rows
      .map((r, i) => ({ r, i, k: rank(r, q) }))
      .filter((x) => x.k >= 0)
      .sort((a, b) => a.k - b.k || a.i - b.i)
      .slice(0, LIMIT)
      .map(({ r }) => ({
        code: r.code,
        name: r.name,
        market: r.market,
        industry: r.industry,
        close: r.close,
        changePct: r.changePct,
      }));
    return Response.json({ items });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
