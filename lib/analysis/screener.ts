import { industryName } from "@/lib/twse/industries";
import { getCompanies, getMonthlyRevenues, getQuotes, getValuations } from "@/lib/twse/sources";
import { getTpexCompanies, getTpexQuotes, getTpexRevenues, getTpexValuations } from "@/lib/twse/tpex";
import type { Company, MonthlyRevenue, Quote, Valuation } from "@/lib/twse/types";

export type Market = "上市" | "上櫃";

export type ScreenerRow = {
  code: string;
  name: string;
  market: Market;
  industry: string;
  isStock: boolean; // 普通股（排除 ETF、權證等）
  close: number | null;
  change: number | null;
  changePct: number | null;
  volumeLots: number | null; // 張
  valueYi: number | null; // 成交值（億元）
  pe: number | null;
  yield: number | null;
  pb: number | null;
  revYoy: number | null;
  cumRevYoy: number | null;
};

export type ScreenerData = {
  date: string; // 上市行情日期
  tpexDate: string | null; // 上櫃行情日期
  revenueMonth: string | null;
  rows: ScreenerRow[];
  warnings: string[];
};

type MarketData = {
  quotes: Record<string, Quote>;
  valuations: Record<string, Valuation>;
  companies: Record<string, Company>;
  revenues: Record<string, MonthlyRevenue>;
};

function toRows(market: Market, d: MarketData): ScreenerRow[] {
  return Object.values(d.quotes).map((q) => {
    const v = d.valuations[q.code];
    const c = d.companies[q.code];
    const rev = d.revenues[q.code];
    const prevClose = q.close !== null && q.change !== null ? q.close - q.change : null;
    return {
      code: q.code,
      name: q.name,
      market,
      industry: c || rev ? industryName(c?.industryCode, rev?.industry) : q.code.startsWith("0") ? "ETF" : "其他",
      isStock: /^[1-9]\d{3}$/.test(q.code),
      close: q.close,
      change: q.change,
      changePct: prevClose ? Math.round((q.change! / prevClose) * 10000) / 100 : null,
      volumeLots: q.volume !== null ? Math.round(q.volume / 1000) : null,
      valueYi: q.value !== null ? Math.round(q.value / 1e6) / 100 : null,
      pe: v?.pe ?? null,
      yield: v?.yield ?? null,
      pb: v?.pb ?? null,
      revYoy: rev?.yoyPct != null ? Math.round(rev.yoyPct * 10) / 10 : null,
      cumRevYoy: rev?.cumYoyPct != null ? Math.round(rev.cumYoyPct * 10) / 10 : null,
    };
  });
}

async function loadTwse(): Promise<MarketData> {
  const [quotes, valuations, companies, revenues] = await Promise.all([
    getQuotes(),
    getValuations(),
    getCompanies(),
    getMonthlyRevenues(),
  ]);
  return { quotes, valuations, companies, revenues };
}

async function loadTpex(): Promise<MarketData> {
  const [quotes, valuations, companies, revenues] = await Promise.all([
    getTpexQuotes(),
    getTpexValuations().catch(() => ({})),
    getTpexCompanies().catch(() => ({})),
    getTpexRevenues().catch(() => ({})),
  ]);
  return { quotes, valuations, companies, revenues };
}

export async function getScreenerData(): Promise<ScreenerData> {
  // 上市與上櫃各自載入；其中一邊失敗時另一邊仍可顯示
  const [twse, tpex] = await Promise.allSettled([loadTwse(), loadTpex()]);
  if (twse.status === "rejected" && tpex.status === "rejected") throw twse.reason;

  const warnings: string[] = [];
  const rows: ScreenerRow[] = [];
  if (twse.status === "fulfilled") rows.push(...toRows("上市", twse.value));
  else warnings.push("上市行情暫時無法取得，目前只顯示上櫃股票。");
  if (tpex.status === "fulfilled") rows.push(...toRows("上櫃", tpex.value));
  else warnings.push("上櫃行情暫時無法取得，目前只顯示上市股票。");

  rows.sort((a, b) => (b.valueYi ?? 0) - (a.valueYi ?? 0));
  const first = <T,>(r: Record<string, T> | undefined) => (r ? Object.values(r)[0] : undefined);
  const twseData = twse.status === "fulfilled" ? twse.value : undefined;
  const tpexData = tpex.status === "fulfilled" ? tpex.value : undefined;
  return {
    date: first(twseData?.quotes)?.date ?? "",
    tpexDate: first(tpexData?.quotes)?.date ?? null,
    revenueMonth: first(twseData?.revenues)?.ym ?? first(tpexData?.revenues)?.ym ?? null,
    rows,
    warnings,
  };
}
