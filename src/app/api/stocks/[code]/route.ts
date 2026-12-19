import { requireApiUser } from "@/lib/auth/session";
import {
  getChipReport,
  getEntryReport,
  getFundamentalReport,
  getNewsReport,
  getOverview,
  getTechnicalReport,
  StockNotFoundError,
} from "@/lib/analysis/report";
import { getVerdictReport } from "@/lib/analysis/verdict";

// GET /api/stocks/2330?section=overview|fundamental|technical|chips|entry|news|verdict
// 不帶 section 時回傳全部（第一次查詢某檔股票可能需要數十秒，因為證交所有請求頻率限制）
const SECTIONS = {
  overview: getOverview,
  fundamental: getFundamentalReport,
  technical: getTechnicalReport,
  chips: getChipReport,
  entry: getEntryReport,
  news: getNewsReport,
  verdict: getVerdictReport,
} as const;

export async function GET(request: Request, ctx: RouteContext<"/api/stocks/[code]">) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;

  const { code } = await ctx.params;
  if (!/^[0-9A-Z]{4,6}$/i.test(code)) {
    return Response.json({ error: "股票代號格式錯誤" }, { status: 400 });
  }
  const section = new URL(request.url).searchParams.get("section");

  try {
    if (section) {
      const fn = SECTIONS[section as keyof typeof SECTIONS];
      if (!fn) return Response.json({ error: `未知的 section：${section}` }, { status: 400 });
      return Response.json(await fn(code.toUpperCase()));
    }
    const upper = code.toUpperCase();
    const overview = await getOverview(upper);
    const [fundamental, technical, chips, entry] = await Promise.all([
      getFundamentalReport(upper),
      getTechnicalReport(upper),
      getChipReport(upper),
      getEntryReport(upper),
    ]);
    return Response.json({ overview, fundamental, technical, chips, entry });
  } catch (error) {
    const status = error instanceof StockNotFoundError ? 404 : 502;
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status },
    );
  }
}
