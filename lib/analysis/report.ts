// 個股分析：把各資料來源組合成基本面、技術面、籌碼面報告，並估算進場價格。
//
// 資料來源優先順序：
//   個股歷史資料 → FinMind（一次取得多年資料，也支援上櫃股票）
//   FinMind 失敗（額度用完、網路問題）→ 改用證交所 / 公開資訊觀測站資料
//
// 分數為規則式評分（0~100，50 為中性），每一分都附上理由，方便檢查。

import {
  type FmBalance,
  type FmQuarter,
  getFmBalance,
  getFmCashFlow,
  getFmDividends,
  getFmIncome,
  getFmInstitutional,
  getFmMargin,
  getFmPer,
  getFmPrices,
  getFmRevenue,
  getFmShareholding,
  getStockInfoList,
} from "@/lib/finmind/datasets";
import { getStockNews } from "@/lib/news/rss";
import { concentrationLevel, getBrokerReport } from "./brokers";
import { industryName } from "@/lib/twse/industries";
import { taipeiToday } from "@/lib/twse/parse";
import {
  getBalanceSheets,
  getCompanies,
  getDividends,
  getIncomeStatements,
  getInstitutionalByDate,
  getMargins,
  getMonthlyRevenues,
  getPriceHistory,
  getProfitAnalyses,
  getQuotes,
  getTdccHistory,
  getValuations,
  getValuationsByDate,
} from "@/lib/twse/sources";
import { getTpexCompanies, getTpexQuotes, getTpexRevenues, getTpexValuations } from "@/lib/twse/tpex";
import type { Company, Margin, MonthlyRevenue, PriceBar, Valuation } from "@/lib/twse/types";
import { bollinger, kd, last, lastAt, macd, median, rsi, sma } from "./indicators";
import type {
  Band,
  ChartPoint,
  ChipReport,
  DividendRow,
  DividendYear,
  EntryReport,
  FundamentalReport,
  InstitutionalDay,
  InstitutionalSum,
  Overview,
  QuarterRow,
  Reason,
  Score,
  Source,
  TdccSummary,
  TechnicalReport,
  ValuationMethod,
} from "./types";

export class StockNotFoundError extends Error {}

type ScoredReason = Reason & { delta: number };

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;
const fmt = (n: number, digits = 1) => n.toLocaleString("zh-TW", { maximumFractionDigits: digits });
const sumOf = (values: (number | null)[]) =>
  values.every((v) => v !== null) ? (values as number[]).reduce((a, b) => a + b, 0) : null;
const toYi = (n: number | null) => (n === null ? null : round(n / 1e8, 2));

function makeScore(base: number, reasons: ScoredReason[]): Score {
  const score = Math.max(0, Math.min(100, Math.round(base + reasons.reduce((a, r) => a + r.delta, 0))));
  return { score, reasons: reasons.map(({ text, tone, delta }) => ({ text, tone, weight: Math.abs(delta) })) };
}

function warnFallback(what: string, error: unknown) {
  console.warn(`[report] FinMind ${what}失敗，改用證交所資料：`, error instanceof Error ? error.message : error);
}

/** 依台股價格級距取最接近的合法價格（向下） */
export function tickRound(price: number): number {
  const tick =
    price < 10 ? 0.01 : price < 50 ? 0.05 : price < 100 ? 0.1 : price < 500 ? 0.5 : price < 1000 ? 1 : 5;
  return round(Math.floor(price / tick + 1e-9) * tick, 2);
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

// ───────────────────────── 價格資料 ─────────────────────────

/** 日 K：優先 FinMind（約一年、一次請求），失敗時改用證交所（近 7 個月，逐月請求） */
export async function getPriceBars(code: string): Promise<{ bars: PriceBar[]; source: Source }> {
  try {
    const bars = await getFmPrices(code);
    if (bars.length >= 30) return { bars, source: "FinMind" };
  } catch (error) {
    warnFallback("股價", error);
  }
  return { bars: await getPriceHistory(code, 7), source: "證交所" };
}

// ───────────────────────── 概覽 ─────────────────────────

/** 上市 / 上櫃的全市場資料（櫃買中心失敗時不影響上市股票） */
async function loadMarket(market: "上市" | "上櫃") {
  if (market === "上市") {
    const [quotes, valuations, companies, revenues] = await Promise.all([
      getQuotes(),
      getValuations(),
      getCompanies(),
      getMonthlyRevenues(),
    ]);
    return { quotes, valuations, companies, revenues };
  }
  const [quotes, valuations, companies, revenues] = await Promise.all([
    getTpexQuotes(),
    getTpexValuations().catch(() => ({}) as Record<string, Valuation>),
    getTpexCompanies().catch(() => ({}) as Record<string, Company>),
    getTpexRevenues().catch(() => ({}) as Record<string, MonthlyRevenue>),
  ]);
  return { quotes, valuations, companies, revenues };
}

export async function getOverview(code: string): Promise<Overview> {
  for (const market of ["上市", "上櫃"] as const) {
    let data;
    try {
      data = await loadMarket(market);
    } catch (error) {
      if (market === "上市") throw error;
      console.warn("[report] 櫃買中心資料取得失敗：", error instanceof Error ? error.message : error);
      break;
    }
    const quote = data.quotes[code];
    if (!quote) continue;
    const company = data.companies[code] ?? null;
    const overview: Overview = {
      code,
      name: quote.name,
      industry: industryName(company?.industryCode, data.revenues[code]?.industry),
      market,
      quote,
      valuation: data.valuations[code] ?? null,
      company,
    };
    // 每日行情 OpenAPI 傍晚才更新；若 FinMind 已有較新的收盤價就用較新的
    try {
      const bars = await getFmPrices(code);
      const lastBar = bars.at(-1);
      if (lastBar && lastBar.date > quote.date) overview.quote = quoteFromBars(code, quote.name, bars);
    } catch {
      // 沒關係，維持原本資料
    }
    return overview;
  }

  // 其他（興櫃等）：改用 FinMind
  let info;
  try {
    info = (await getStockInfoList())[code];
  } catch {
    throw new StockNotFoundError(`找不到上市股票代號 ${code}（FinMind 目前無法使用，無法查詢上櫃股票）`);
  }
  if (!info) throw new StockNotFoundError(`找不到股票代號 ${code}`);
  const [bars, per] = await Promise.all([getFmPrices(code), getFmPer(code).catch(() => [])]);
  if (!bars.length) throw new StockNotFoundError(`股票 ${code} 沒有近期成交資料`);
  const latestPer = per.at(-1);
  return {
    code,
    name: info.name,
    industry: info.industry,
    market: info.market,
    quote: quoteFromBars(code, info.name, bars),
    valuation: latestPer ? { code, pe: latestPer.pe, pb: latestPer.pb, yield: latestPer.yield } : null,
    company: null,
  };
}

function quoteFromBars(code: string, name: string, bars: PriceBar[]) {
  const b = bars.at(-1)!;
  const prev = bars.at(-2);
  return {
    code,
    name,
    date: b.date,
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    change: prev ? round(b.close - prev.close) : null,
    volume: b.volume,
    value: b.value,
    transactions: null,
  };
}

// ───────────────────────── 基本面 ─────────────────────────

/** 依除息日所在年度彙總現金股利 */
function dividendYears(rows: DividendRow[]): DividendYear[] {
  const map = new Map<number, DividendYear>();
  for (const r of rows) {
    if (!r.exDate) continue;
    const year = Number(r.exDate.slice(0, 4));
    const y = map.get(year) ?? { year, cash: 0, stock: 0 };
    y.cash = round(y.cash + r.cash, 4);
    y.stock = round(y.stock + r.stock, 4);
    map.set(year, y);
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}

export async function getFundamentalReport(code: string): Promise<FundamentalReport> {
  const overview = await getOverview(code);
  try {
    return await fundamentalFromFinMind(code, overview);
  } catch (error) {
    if (overview.market !== "上市") throw error;
    warnFallback("財報", error);
    return fundamentalFromTwse(code, overview);
  }
}

async function fundamentalFromFinMind(code: string, overview: Overview): Promise<FundamentalReport> {
  const [income, balance, cashFlow, revenue, dividends, holding] = await Promise.all([
    getFmIncome(code),
    getFmBalance(code),
    getFmCashFlow(code),
    getFmRevenue(code),
    getFmDividends(code),
    getFmShareholding(code).catch(() => []),
  ]);
  if (!income.length && !revenue.length) throw new Error("FinMind 沒有這檔股票的財報資料");

  const isFinancial = overview.industry.includes("金融") || overview.company?.industryCode === "17";
  const close = overview.quote.close;
  const q = income.slice(-12);
  const latest: FmQuarter | undefined = income.at(-1);
  const last4 = income.slice(-4);
  const prev4 = income.slice(-8, -4);
  const epsTtm = last4.length === 4 ? sumOf(last4.map((x) => x.eps)) : null;
  const epsTtmPrev = prev4.length === 4 ? sumOf(prev4.map((x) => x.eps)) : null;
  const epsGrowthPct =
    epsTtm !== null && epsTtmPrev !== null && epsTtmPrev > 0 ? round(((epsTtm - epsTtmPrev) / epsTtmPrev) * 100) : null;
  const thisYear = latest ? income.filter((x) => x.date.startsWith(latest.date.slice(0, 4))) : [];
  const epsCumulative = thisYear.length ? sumOf(thisYear.map((x) => x.eps)) : null;
  const epsAnnualized = epsCumulative !== null && thisYear.length ? round((epsCumulative / thisYear.length) * 4) : null;

  const bal: FmBalance | undefined = balance.at(-1);
  const netTtm = last4.length === 4 ? sumOf(last4.map((x) => x.netIncome)) : null;
  const roe = netTtm !== null && bal?.equityParent ? round((netTtm / bal.equityParent) * 100) : null;
  const debtRatio = bal?.liabilities != null && bal.totalAssets ? round((bal.liabilities / bal.totalAssets) * 100) : null;
  const currentRatio =
    bal?.currentAssets != null && bal.currentLiabilities ? round((bal.currentAssets / bal.currentLiabilities) * 100) : null;
  const shares = holding.at(-1)?.sharesIssued ?? overview.company?.shares ?? null;
  const bvps =
    bal?.equityParent && shares
      ? round(bal.equityParent / shares)
      : close && overview.valuation?.pb
        ? round(close / overview.valuation.pb)
        : null;

  const cf4 = cashFlow.slice(-4);
  const operatingTtm = cf4.length === 4 ? sumOf(cf4.map((x) => x.operating)) : null;
  const capexTtm = cf4.length === 4 ? sumOf(cf4.map((x) => x.capex)) : null;
  const fcfTtm = operatingTtm !== null && capexTtm !== null ? operatingTtm + capexTtm : null;

  const margin = (a: number | null, b: number | null) => (a !== null && b ? round((a / b) * 100) : null);
  const quarters: QuarterRow[] = q.map((x) => ({
    label: x.label,
    eps: x.eps,
    revenue: toYi(x.revenue),
    grossMargin: margin(x.grossProfit, x.revenue),
    opMargin: margin(x.operatingIncome, x.revenue),
    netMargin: margin(x.netIncome, x.revenue),
  }));
  const lastQ = quarters.at(-1);

  const revenueHistory = revenue.slice(-24).map((r) => ({ ...r, revenue: round(r.revenue / 1e8, 2) }));
  const lastRev = revenue.at(-1);
  let cumYoyPct: number | null = null;
  let cumRevenue: number | null = null;
  if (lastRev) {
    const [y, m] = lastRev.ym.split("-");
    const cur = revenue.filter((r) => r.ym.startsWith(y) && r.ym <= lastRev.ym);
    const prevYear = revenue.filter((r) => r.ym.startsWith(String(Number(y) - 1)) && r.ym.slice(5) <= m);
    cumRevenue = cur.reduce((a, r) => a + r.revenue, 0);
    const prevSum = prevYear.reduce((a, r) => a + r.revenue, 0);
    if (prevYear.length === cur.length && prevSum > 0) cumYoyPct = round(((cumRevenue - prevSum) / prevSum) * 100);
  }

  const dividendRows: DividendRow[] = dividends
    .map((d) => ({ period: d.period, cash: d.cash, stock: d.stock, exDate: d.exDate, payDate: d.payDate }))
    .sort((a, b) => (b.exDate ?? b.period).localeCompare(a.exDate ?? a.period));
  const years = dividendYears(dividendRows);
  const today = taipeiToday();
  const oneYearAgo = new Date(Date.UTC(today.y - 1, today.m - 1, today.d)).toISOString().slice(0, 10);
  const recent = dividendRows.filter((d) => d.exDate && d.exDate > oneYearAgo && d.exDate <= today.iso);
  const annualCashDividend = recent.length
    ? round(recent.reduce((a, d) => a + d.cash, 0))
    : close && overview.valuation?.yield
      ? round((close * overview.valuation.yield) / 100)
      : null;
  const complete = years.filter((y) => y.year < today.y).slice(0, 3);
  const avgCashDividend3y = complete.length ? round(complete.reduce((a, y) => a + y.cash, 0) / complete.length) : null;

  // ── 評分 ──
  const r: ScoredReason[] = [];
  if (lastRev?.yoyPct != null) {
    const y = lastRev.yoyPct;
    if (y > 20) r.push({ delta: 8, tone: "good", text: `${lastRev.ym} 月營收年增 ${fmt(y)}%，成長強勁` });
    else if (y > 0) r.push({ delta: 4, tone: "good", text: `${lastRev.ym} 月營收年增 ${fmt(y)}%` });
    else if (y < -10) r.push({ delta: -8, tone: "bad", text: `${lastRev.ym} 月營收年減 ${fmt(-y)}%，衰退明顯` });
    else r.push({ delta: -3, tone: "bad", text: `${lastRev.ym} 月營收年減 ${fmt(-y)}%` });
  }
  const last3 = revenue.slice(-3).map((x) => x.yoyPct);
  if (last3.length === 3 && last3.every((v) => v !== null)) {
    const avg = (last3 as number[]).reduce((a, b) => a + b, 0) / 3;
    if (avg > 10) r.push({ delta: 6, tone: "good", text: `近 3 個月營收平均年增 ${fmt(avg)}%，成長具延續性` });
    else if (avg < -5) r.push({ delta: -6, tone: "bad", text: `近 3 個月營收平均年減 ${fmt(-avg)}%` });
  }
  if (cumYoyPct !== null) {
    if (cumYoyPct > 0) r.push({ delta: 4, tone: "good", text: `今年累計營收年增 ${fmt(cumYoyPct)}%` });
    else r.push({ delta: -4, tone: "bad", text: `今年累計營收年減 ${fmt(-cumYoyPct)}%` });
  }
  if (epsTtm !== null) {
    if (epsTtm <= 0) r.push({ delta: -15, tone: "bad", text: `近四季 EPS ${fmt(epsTtm, 2)} 元，處於虧損` });
    else if (epsGrowthPct !== null) {
      if (epsGrowthPct > 20) r.push({ delta: 10, tone: "good", text: `近四季 EPS ${fmt(epsTtm, 2)} 元，較前四季成長 ${fmt(epsGrowthPct)}%` });
      else if (epsGrowthPct > 0) r.push({ delta: 5, tone: "good", text: `近四季 EPS ${fmt(epsTtm, 2)} 元，較前四季成長 ${fmt(epsGrowthPct)}%` });
      else if (epsGrowthPct < -20) r.push({ delta: -8, tone: "bad", text: `近四季 EPS ${fmt(epsTtm, 2)} 元，較前四季衰退 ${fmt(-epsGrowthPct)}%` });
      else r.push({ delta: -3, tone: "bad", text: `近四季 EPS ${fmt(epsTtm, 2)} 元，較前四季衰退 ${fmt(-epsGrowthPct)}%` });
    } else r.push({ delta: 4, tone: "good", text: `近四季 EPS ${fmt(epsTtm, 2)} 元，獲利為正` });
  }
  if (roe !== null) {
    if (roe > 15) r.push({ delta: 10, tone: "good", text: `近四季 ROE ${fmt(roe)}%，資本運用效率佳` });
    else if (roe > 8) r.push({ delta: 5, tone: "good", text: `近四季 ROE ${fmt(roe)}%` });
    else if (roe < 0) r.push({ delta: -8, tone: "bad", text: `近四季 ROE ${fmt(roe)}%，股東權益報酬為負` });
    else r.push({ delta: 0, tone: "neutral", text: `近四季 ROE ${fmt(roe)}%，表現普通` });
  }
  if (!isFinancial && lastQ?.grossMargin != null) {
    const sameQLastYear = quarters.at(-5);
    const diff = sameQLastYear?.grossMargin != null ? lastQ.grossMargin - sameQLastYear.grossMargin : null;
    if (diff !== null && diff > 1)
      r.push({ delta: 4, tone: "good", text: `${lastQ.label} 毛利率 ${fmt(lastQ.grossMargin)}%，較去年同期提升 ${fmt(diff)} 個百分點` });
    else if (diff !== null && diff < -2)
      r.push({ delta: -4, tone: "bad", text: `${lastQ.label} 毛利率 ${fmt(lastQ.grossMargin)}%，較去年同期下滑 ${fmt(-diff)} 個百分點` });
    else if (lastQ.grossMargin > 30) r.push({ delta: 3, tone: "good", text: `${lastQ.label} 毛利率 ${fmt(lastQ.grossMargin)}%，產品具競爭力` });
  }
  if (!isFinancial && lastQ?.opMargin != null && lastQ.opMargin < 0)
    r.push({ delta: -6, tone: "bad", text: `${lastQ.label} 營業利益率 ${fmt(lastQ.opMargin)}%，本業虧損` });
  if (!isFinancial && fcfTtm !== null) {
    if (fcfTtm > 0) r.push({ delta: 4, tone: "good", text: `近四季自由現金流 ${fmt(fcfTtm / 1e8)} 億元，現金創造能力佳` });
    else r.push({ delta: -4, tone: "bad", text: `近四季自由現金流 ${fmt(fcfTtm / 1e8)} 億元，資本支出大於營業現金流` });
  }
  if (!isFinancial && debtRatio !== null) {
    if (debtRatio > 70) r.push({ delta: -6, tone: "bad", text: `負債比 ${fmt(debtRatio)}%，財務槓桿偏高` });
    else if (debtRatio < 40) r.push({ delta: 3, tone: "good", text: `負債比 ${fmt(debtRatio)}%，財務穩健` });
  }
  if (!isFinancial && currentRatio !== null && currentRatio < 100)
    r.push({ delta: -4, tone: "bad", text: `流動比率 ${fmt(currentRatio)}%，短期償債能力偏弱` });
  const paidYears = years.filter((y) => y.year < today.y && y.year >= today.y - 5 && y.cash > 0).length;
  if (paidYears >= 5) r.push({ delta: 3, tone: "good", text: "近 5 年每年都有發放現金股利" });
  if (isFinancial) r.push({ delta: 0, tone: "neutral", text: "金融保險業：毛利率、負債比、自由現金流不適用，未納入評分" });

  return {
    source: "FinMind",
    revenue: lastRev
      ? {
          code,
          ym: lastRev.ym,
          industry: overview.industry,
          revenue: lastRev.revenue / 1000,
          momPct: lastRev.momPct,
          yoyPct: lastRev.yoyPct,
          cumRevenue: cumRevenue !== null ? cumRevenue / 1000 : null,
          cumYoyPct,
          note: "",
        }
      : null,
    statementPeriod: latest?.label ?? null,
    epsCumulative: epsCumulative !== null ? round(epsCumulative) : null,
    epsAnnualized,
    epsTtm: epsTtm !== null ? round(epsTtm) : null,
    epsTtmPrev: epsTtmPrev !== null ? round(epsTtmPrev) : null,
    epsGrowthPct,
    roeAnnualized: roe,
    debtRatio,
    currentRatio,
    bvps,
    profit: lastQ
      ? {
          code,
          year: Number(lastQ.label.slice(0, 4)),
          quarter: Number(lastQ.label.slice(-1)),
          grossMargin: lastQ.grossMargin,
          opMargin: lastQ.opMargin,
          pretaxMargin: null,
          netMargin: lastQ.netMargin,
        }
      : null,
    cashFlow: { operatingTtm: toYi(operatingTtm), capexTtm: toYi(capexTtm), fcfTtm: toYi(fcfTtm) },
    quarters,
    revenueHistory,
    dividends: dividendRows,
    dividendYears: years,
    annualCashDividend,
    avgCashDividend3y,
    isFinancial,
    score: makeScore(50, r),
  };
}

/** 備援：證交所 / 公開資訊觀測站（只有最近一季、最近一個月，且僅限上市） */
async function fundamentalFromTwse(code: string, overview: Overview): Promise<FundamentalReport> {
  const [revenues, incomes, balances, profits, dividends] = await Promise.all([
    getMonthlyRevenues(),
    getIncomeStatements(),
    getBalanceSheets(),
    getProfitAnalyses(),
    getDividends(),
  ]);
  const revenue = revenues[code] ?? null;
  const income = incomes[code] ?? null;
  const balance = balances[code] ?? null;
  const profit = profits[code] ?? null;
  const close = overview.quote.close;
  const pe = overview.valuation?.pe ?? null;
  const yieldPct = overview.valuation?.yield ?? null;
  const isFinancial = overview.company?.industryCode === "17";

  const epsCumulative = income?.eps ?? null;
  const epsAnnualized =
    epsCumulative !== null && income?.quarter ? round((epsCumulative / income.quarter) * 4) : null;
  const epsTtm = close && pe && pe > 0 ? round(close / pe) : null;
  const roeAnnualized =
    income?.netIncomeParent != null && balance?.equityParent && income.quarter
      ? round(((income.netIncomeParent / income.quarter) * 4 * 100) / balance.equityParent)
      : null;
  const debtRatio =
    balance?.totalLiabilities != null && balance.totalAssets
      ? round((balance.totalLiabilities * 100) / balance.totalAssets)
      : null;
  const annualCashDividend = close && yieldPct ? round((close * yieldPct) / 100) : null;

  const r: ScoredReason[] = [];
  if (revenue?.yoyPct != null) {
    const y = revenue.yoyPct;
    if (y > 20) r.push({ delta: 12, tone: "good", text: `月營收年增 ${fmt(y)}%，成長強勁` });
    else if (y > 0) r.push({ delta: 6, tone: "good", text: `月營收年增 ${fmt(y)}%` });
    else if (y < -10) r.push({ delta: -10, tone: "bad", text: `月營收年減 ${fmt(-y)}%，衰退明顯` });
    else r.push({ delta: -4, tone: "bad", text: `月營收年減 ${fmt(-y)}%` });
  }
  if (revenue?.cumYoyPct != null) {
    const y = revenue.cumYoyPct;
    if (y > 10) r.push({ delta: 8, tone: "good", text: `今年累計營收年增 ${fmt(y)}%` });
    else if (y > 0) r.push({ delta: 4, tone: "good", text: `今年累計營收年增 ${fmt(y)}%` });
    else r.push({ delta: -6, tone: "bad", text: `今年累計營收年減 ${fmt(-y)}%` });
  }
  if (epsCumulative !== null) {
    if (epsCumulative > 0)
      r.push({ delta: 6, tone: "good", text: `今年前 ${income!.quarter} 季 EPS ${epsCumulative} 元，獲利為正` });
    else r.push({ delta: -15, tone: "bad", text: `今年前 ${income!.quarter} 季 EPS ${epsCumulative} 元，處於虧損` });
  }
  if (roeAnnualized !== null) {
    if (roeAnnualized > 15) r.push({ delta: 12, tone: "good", text: `年化 ROE ${fmt(roeAnnualized)}%，資本運用效率佳` });
    else if (roeAnnualized > 8) r.push({ delta: 6, tone: "good", text: `年化 ROE ${fmt(roeAnnualized)}%` });
    else if (roeAnnualized < 0) r.push({ delta: -10, tone: "bad", text: `年化 ROE ${fmt(roeAnnualized)}%，股東權益報酬為負` });
    else r.push({ delta: 0, tone: "neutral", text: `年化 ROE ${fmt(roeAnnualized)}%，表現普通` });
  }
  if (profit?.grossMargin != null && !isFinancial) {
    if (profit.grossMargin > 30) r.push({ delta: 6, tone: "good", text: `毛利率 ${fmt(profit.grossMargin)}%，產品具競爭力` });
    else if (profit.grossMargin < 10) r.push({ delta: -4, tone: "bad", text: `毛利率僅 ${fmt(profit.grossMargin)}%` });
  }
  if (profit?.opMargin != null && !isFinancial) {
    if (profit.opMargin > 15) r.push({ delta: 6, tone: "good", text: `營業利益率 ${fmt(profit.opMargin)}%` });
    else if (profit.opMargin < 0) r.push({ delta: -8, tone: "bad", text: `營業利益率 ${fmt(profit.opMargin)}%，本業虧損` });
  }
  if (debtRatio !== null && !isFinancial) {
    if (debtRatio > 70) r.push({ delta: -8, tone: "bad", text: `負債比 ${fmt(debtRatio)}%，財務槓桿偏高` });
    else if (debtRatio < 40) r.push({ delta: 4, tone: "good", text: `負債比 ${fmt(debtRatio)}%，財務穩健` });
  }
  if (isFinancial) r.push({ delta: 0, tone: "neutral", text: "金融保險業：負債比與毛利率不適用，未納入評分" });

  const dividendRows: DividendRow[] = (dividends[code] ?? []).map((d) => ({
    period: d.period,
    cash: d.cash,
    stock: d.stock,
    exDate: null,
    payDate: null,
  }));

  return {
    source: "證交所",
    revenue,
    statementPeriod: income ? `${income.year}Q${income.quarter}` : null,
    epsCumulative,
    epsAnnualized,
    epsTtm,
    epsTtmPrev: null,
    epsGrowthPct: null,
    roeAnnualized,
    debtRatio,
    currentRatio: null,
    bvps: balance?.bvps ?? null,
    profit,
    cashFlow: null,
    quarters: [],
    revenueHistory: [],
    dividends: dividendRows,
    dividendYears: [],
    annualCashDividend,
    avgCashDividend3y: null,
    isFinancial,
    score: makeScore(50, r),
  };
}

// ───────────────────────── 技術面 ─────────────────────────

export async function getTechnicalReport(code: string): Promise<TechnicalReport> {
  const { bars, source } = await getPriceBars(code);
  if (bars.length < 30) throw new Error("歷史價格資料不足，無法計算技術指標");

  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const vols = bars.map((b) => b.volume / 1000);

  const ma5 = sma(closes, 5);
  const ma20 = sma(closes, 20);
  const ma60 = sma(closes, 60);
  const ma120 = sma(closes, 120);
  const ma240 = sma(closes, 240);
  const bb = bollinger(closes);
  const r14 = rsi(closes);
  const kdv = kd(highs, lows, closes);
  const m = macd(closes);
  const vol20 = sma(vols, 20);

  const close = closes.at(-1)!;
  const recent60 = bars.slice(-60);
  const recent250 = bars.slice(-250);
  const high60 = Math.max(...recent60.map((b) => b.high));
  const low60 = Math.min(...recent60.map((b) => b.low));
  const high250 = Math.max(...recent250.map((b) => b.high));
  const low250 = Math.min(...recent250.map((b) => b.low));
  const cur = { ma5: last(ma5), ma20: last(ma20), ma60: last(ma60), ma120: last(ma120), ma240: last(ma240) };
  const k = last(kdv.k);
  const d = last(kdv.d);
  const rsiNow = last(r14);
  const hist = last(m.hist);
  const histPrev = lastAt(m.hist, 1);
  const volumeRatio = vol20.at(-1) ? round(vols.at(-1)! / vol20.at(-1)!) : null;
  const dayChange = closes.length > 1 ? close - closes.at(-2)! : 0;

  const r: ScoredReason[] = [];
  if (cur.ma20 !== null) {
    if (close > cur.ma20) r.push({ delta: 8, tone: "good", text: `股價站上月線（MA20 ${fmt(cur.ma20)}）` });
    else r.push({ delta: -8, tone: "bad", text: `股價跌破月線（MA20 ${fmt(cur.ma20)}）` });
  }
  if (cur.ma20 !== null && cur.ma60 !== null) {
    if (cur.ma5 !== null && cur.ma5 > cur.ma20 && cur.ma20 > cur.ma60)
      r.push({ delta: 12, tone: "good", text: "均線多頭排列（MA5 > MA20 > MA60）" });
    else if (cur.ma5 !== null && cur.ma5 < cur.ma20 && cur.ma20 < cur.ma60)
      r.push({ delta: -12, tone: "bad", text: "均線空頭排列（MA5 < MA20 < MA60）" });
    else if (cur.ma20 > cur.ma60) r.push({ delta: 4, tone: "good", text: "月線在季線之上，中期趨勢偏多" });
    else r.push({ delta: -4, tone: "bad", text: "月線在季線之下，中期趨勢偏弱" });
  }
  if (cur.ma240 !== null) {
    if (close > cur.ma240) r.push({ delta: 4, tone: "good", text: `股價在年線（MA240 ${fmt(cur.ma240)}）之上，長期趨勢向上` });
    else r.push({ delta: -4, tone: "bad", text: `股價在年線（MA240 ${fmt(cur.ma240)}）之下，長期趨勢偏弱` });
  } else if (cur.ma120 !== null) {
    if (close > cur.ma120) r.push({ delta: 4, tone: "good", text: `股價在半年線（MA120 ${fmt(cur.ma120)}）之上` });
    else r.push({ delta: -4, tone: "bad", text: `股價在半年線（MA120 ${fmt(cur.ma120)}）之下` });
  }
  if (rsiNow !== null) {
    if (rsiNow > 80) r.push({ delta: -6, tone: "bad", text: `RSI ${fmt(rsiNow)}，短線過熱，追高風險大` });
    else if (rsiNow >= 50) r.push({ delta: 6, tone: "good", text: `RSI ${fmt(rsiNow)}，多方動能` });
    else if (rsiNow >= 30) r.push({ delta: -2, tone: "neutral", text: `RSI ${fmt(rsiNow)}，動能偏弱` });
    else r.push({ delta: 2, tone: "neutral", text: `RSI ${fmt(rsiNow)}，超賣區，留意止跌訊號` });
  }
  if (k !== null && d !== null) {
    const kPrev = lastAt(kdv.k, 1);
    const dPrev = lastAt(kdv.d, 1);
    const golden = kPrev !== null && dPrev !== null && kPrev <= dPrev && k > d;
    const dead = kPrev !== null && dPrev !== null && kPrev >= dPrev && k < d;
    if (golden) r.push({ delta: 8, tone: "good", text: `KD 黃金交叉（K ${fmt(k)} / D ${fmt(d)}）` });
    else if (dead) r.push({ delta: -8, tone: "bad", text: `KD 死亡交叉（K ${fmt(k)} / D ${fmt(d)}）` });
    else if (k > d) r.push({ delta: 4, tone: "good", text: `K 值在 D 值之上（K ${fmt(k)} / D ${fmt(d)}）` });
    else r.push({ delta: -4, tone: "bad", text: `K 值在 D 值之下（K ${fmt(k)} / D ${fmt(d)}）` });
    if (k > 80) r.push({ delta: 0, tone: "neutral", text: "KD 位於 80 以上高檔區" });
    if (k < 20) r.push({ delta: 0, tone: "neutral", text: "KD 位於 20 以下低檔區" });
  }
  if (hist !== null) {
    if (hist > 0 && histPrev !== null && hist >= histPrev)
      r.push({ delta: 6, tone: "good", text: "MACD 柱狀體為正且擴大，多方力道增強" });
    else if (hist > 0) r.push({ delta: 2, tone: "good", text: "MACD 柱狀體為正但收斂" });
    else if (histPrev !== null && hist < histPrev)
      r.push({ delta: -6, tone: "bad", text: "MACD 柱狀體為負且擴大，空方力道增強" });
    else r.push({ delta: -2, tone: "bad", text: "MACD 柱狀體為負但收斂" });
  }
  if (volumeRatio !== null && volumeRatio > 1.5) {
    if (dayChange > 0) r.push({ delta: 4, tone: "good", text: `帶量上漲（成交量為 20 日均量 ${volumeRatio} 倍）` });
    else if (dayChange < 0) r.push({ delta: -4, tone: "bad", text: `帶量下跌（成交量為 20 日均量 ${volumeRatio} 倍）` });
  }
  if (bars.length >= 200) {
    const pos = (close - low250) / (high250 - low250 || 1);
    if (pos < 0.2) r.push({ delta: 0, tone: "neutral", text: `股價位於近一年區間的低檔（${fmt(pos * 100, 0)}%）` });
    else if (pos > 0.9) r.push({ delta: 0, tone: "neutral", text: `股價接近近一年高點（${fmt(pos * 100, 0)}%）` });
  }

  const levels = [
    { label: "MA20 月線", price: cur.ma20 },
    { label: "MA60 季線", price: cur.ma60 },
    { label: "MA120 半年線", price: cur.ma120 },
    { label: "MA240 年線", price: cur.ma240 },
    { label: "布林下軌", price: last(bb.lower) },
    { label: "布林上軌", price: last(bb.upper) },
    { label: "近 60 日低點", price: low60 },
    { label: "近 60 日高點", price: high60 },
    { label: "近一年低點", price: bars.length >= 200 ? low250 : null },
    { label: "近一年高點", price: bars.length >= 200 ? high250 : null },
  ].filter((l): l is { label: string; price: number } => l.price !== null);
  const supports = levels
    .filter((l) => l.price < close)
    .map((l) => ({ ...l, price: round(l.price) }))
    .sort((a, b) => b.price - a.price);
  const resistances = levels
    .filter((l) => l.price > close)
    .map((l) => ({ ...l, price: round(l.price) }))
    .sort((a, b) => a.price - b.price);

  const rd = (v: number | null) => (v === null ? null : round(v));
  const start = Math.max(0, bars.length - 250);
  const chart: ChartPoint[] = bars.slice(start).map((b, j) => {
    const i = start + j;
    return {
      date: b.date,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: Math.round(b.volume / 1000),
      ma5: rd(ma5[i]),
      ma20: rd(ma20[i]),
      ma60: rd(ma60[i]),
      bbUpper: rd(bb.upper[i]),
      bbLower: rd(bb.lower[i]),
      k: rd(kdv.k[i]),
      d: rd(kdv.d[i]),
      rsi: rd(r14[i]),
      dif: rd(m.dif[i]),
      signal: rd(m.signal[i]),
      hist: rd(m.hist[i]),
    };
  });

  return {
    source,
    lastDate: bars.at(-1)!.date,
    close,
    ma: { ma5: rd(cur.ma5), ma20: rd(cur.ma20), ma60: rd(cur.ma60), ma120: rd(cur.ma120), ma240: rd(cur.ma240) },
    bb: { upper: rd(last(bb.upper)), mid: rd(last(bb.mid)), lower: rd(last(bb.lower)) },
    rsi: rd(rsiNow),
    k: rd(k),
    d: rd(d),
    macd: { dif: rd(last(m.dif)), signal: rd(last(m.signal)), hist: rd(hist) },
    high60,
    low60,
    high250,
    low250,
    volumeRatio,
    supports,
    resistances,
    chart,
    score: makeScore(50, r),
  };
}

// ───────────────────────── 籌碼面 ─────────────────────────

function summarizeTdcc(levels: TdccSummary["levels"], date: string): TdccSummary {
  const pctOf = (from: number, to: number) =>
    round(levels.filter((l) => l.level >= from && l.level <= to).reduce((a, l) => a + l.pct, 0));
  const total = levels.find((l) => l.level === 17);
  return {
    date,
    holders: total?.holders ?? levels.filter((l) => l.level <= 15).reduce((a, l) => a + l.holders, 0),
    bigHolderPct: pctOf(15, 15),
    over400Pct: pctOf(12, 15),
    retailPct: pctOf(1, 8),
    levels,
  };
}

function streak(values: number[]): number {
  if (!values.length || values[0] === 0) return 0;
  const sign = Math.sign(values[0]);
  let n = 0;
  for (const v of values) {
    if (Math.sign(v) !== sign) break;
    n++;
  }
  return n * sign;
}

function sumDays(days: InstitutionalDay[], n: number): InstitutionalSum {
  return days.slice(0, n).reduce(
    (acc, d) => ({
      foreign: acc.foreign + d.foreign,
      trust: acc.trust + d.trust,
      dealer: acc.dealer + d.dealer,
      total: acc.total + d.total,
    }),
    { foreign: 0, trust: 0, dealer: 0, total: 0 },
  );
}

/** 三大法人（新到舊，單位：張） */
async function getInstitutionalDays(code: string, bars: PriceBar[]): Promise<{ days: InstitutionalDay[]; source: Source }> {
  try {
    const rows = await getFmInstitutional(code);
    if (rows.length) {
      return {
        source: "FinMind",
        days: rows
          .map((r) => ({
            date: r.date,
            foreign: Math.round(r.foreign / 1000),
            trust: Math.round(r.trust / 1000),
            dealer: Math.round(r.dealer / 1000),
            total: Math.round(r.total / 1000),
          }))
          .reverse()
          .slice(0, 60),
      };
    }
  } catch (error) {
    warnFallback("三大法人", error);
  }
  const days: InstitutionalDay[] = [];
  for (const date of bars.map((b) => b.date).reverse().slice(0, 10)) {
    const day = await getInstitutionalByDate(date);
    if (!day) continue; // 當天資料尚未公布
    const row = day[code];
    days.push({
      date,
      foreign: Math.round((row?.foreign ?? 0) / 1000),
      trust: Math.round((row?.trust ?? 0) / 1000),
      dealer: Math.round((row?.dealer ?? 0) / 1000),
      total: Math.round((row?.total ?? 0) / 1000),
    });
  }
  return { days, source: "證交所" };
}

export async function getChipReport(code: string): Promise<ChipReport> {
  const [{ bars }, overview] = await Promise.all([getPriceBars(code), getOverview(code)]);
  const [{ days: institutional, source }, fmMargin, fmHolding, twseMargins, tdccWeeks, brokers] = await Promise.all([
    getInstitutionalDays(code, bars),
    getFmMargin(code).catch(() => []),
    getFmShareholding(code).catch(() => []),
    getMargins().catch(() => ({}) as Record<string, Margin>),
    getTdccHistory(code).catch((error) => {
      console.warn("[chips] 集保資料取得失敗：", error);
      return [];
    }),
    // 券商分點（富邦主力進出）：取不到時不影響其他籌碼評分
    getBrokerReport(code, bars.at(-1)?.close ?? null).catch((error) => {
      console.warn("[chips] 券商分點資料取得失敗：", error instanceof Error ? error.message : error);
      return null;
    }),
  ]);

  const sum = sumDays(institutional, 10);
  const sums = [5, 20, 60]
    .filter((n) => institutional.length >= Math.min(n, 5))
    .map((n) => ({ days: Math.min(n, institutional.length), sum: sumDays(institutional, n) }));
  const foreignStreak = streak(institutional.map((d) => d.foreign));
  const trustStreak = streak(institutional.map((d) => d.trust));
  const tdcc = tdccWeeks.map((w) => summarizeTdcc(w.levels, w.date));

  const marginHistory = fmMargin.slice(-60).map((m) => ({ date: m.date, margin: m.marginBalance, short: m.shortBalance }));
  const lastM = fmMargin.at(-1);
  const prevM = fmMargin.at(-2);
  const margin: Margin | null = lastM
    ? {
        code,
        marginBuy: lastM.marginBuy,
        marginSell: lastM.marginSell,
        marginPrev: prevM?.marginBalance ?? null,
        marginToday: lastM.marginBalance,
        marginLimit: lastM.marginLimit,
        shortSell: null,
        shortPrev: fmMargin.at(-2)?.shortBalance ?? null,
        shortToday: lastM.shortBalance,
      }
    : (twseMargins[code] ?? null);
  const foreignRatio = fmHolding.map((h) => ({ date: h.date, ratio: h.foreignRatio }));

  const sharesLots = (fmHolding.at(-1)?.sharesIssued ?? overview.company?.shares ?? 0) / 1000;
  const significant = (lots: number) => sharesLots > 0 && Math.abs(lots) / sharesLots >= 0.0005;

  const r: ScoredReason[] = [];
  const s20 = sums.find((s) => s.days >= 20) ?? sums.at(-1);
  if (s20) {
    const n = s20.days;
    const f = s20.sum.foreign;
    if (!significant(f)) r.push({ delta: 0, tone: "neutral", text: `外資近 ${n} 日買賣超 ${fmt(f, 0)} 張，影響不大` });
    else if (f > 0) r.push({ delta: 10, tone: "good", text: `外資近 ${n} 日買超 ${fmt(f, 0)} 張` });
    else r.push({ delta: -10, tone: "bad", text: `外資近 ${n} 日賣超 ${fmt(-f, 0)} 張` });

    const t = s20.sum.trust;
    if (t > 0 && significant(t / 2)) r.push({ delta: 8, tone: "good", text: `投信近 ${n} 日買超 ${fmt(t, 0)} 張` });
    else if (t < 0 && significant(t / 2)) r.push({ delta: -6, tone: "bad", text: `投信近 ${n} 日賣超 ${fmt(-t, 0)} 張` });
  }
  const s5 = sums.find((s) => s.days === 5);
  if (s5 && s20 && s20.days > 5 && significant(s5.sum.foreign)) {
    if (s5.sum.foreign > 0 && s20.sum.foreign < 0)
      r.push({ delta: 4, tone: "good", text: `外資近 5 日轉為買超 ${fmt(s5.sum.foreign, 0)} 張` });
    else if (s5.sum.foreign < 0 && s20.sum.foreign > 0)
      r.push({ delta: -4, tone: "bad", text: `外資近 5 日轉為賣超 ${fmt(-s5.sum.foreign, 0)} 張` });
  }
  if (foreignStreak >= 3) r.push({ delta: 4, tone: "good", text: `外資連續買超 ${foreignStreak} 日` });
  if (foreignStreak <= -3) r.push({ delta: -4, tone: "bad", text: `外資連續賣超 ${-foreignStreak} 日` });
  if (trustStreak >= 3) r.push({ delta: 4, tone: "good", text: `投信連續買超 ${trustStreak} 日` });
  if (trustStreak <= -3) r.push({ delta: -4, tone: "bad", text: `投信連續賣超 ${-trustStreak} 日` });

  if (foreignRatio.length >= 20) {
    const now = foreignRatio.at(-1)!.ratio;
    const before = foreignRatio.at(-20)!.ratio;
    const diff = round(now - before);
    if (diff >= 0.5) r.push({ delta: 6, tone: "good", text: `外資持股比例 ${now}%，近 20 日增加 ${diff} 個百分點` });
    else if (diff <= -0.5) r.push({ delta: -6, tone: "bad", text: `外資持股比例 ${now}%，近 20 日減少 ${-diff} 個百分點` });
  }

  if (marginHistory.length >= 20 && bars.length >= 20) {
    const mNow = marginHistory.at(-1)!.margin;
    const mBefore = marginHistory.at(-20)!.margin;
    const pNow = bars.at(-1)!.close;
    const pBefore = bars.at(-20)!.close;
    const mChg = mBefore ? ((mNow - mBefore) / mBefore) * 100 : 0;
    const pChg = ((pNow - pBefore) / pBefore) * 100;
    if (mChg > 10 && pChg < 0)
      r.push({ delta: -6, tone: "bad", text: `近 20 日股價下跌 ${fmt(-pChg)}% 但融資增加 ${fmt(mChg)}%，散戶接刀、籌碼凌亂` });
    else if (mChg < -10 && pChg > 0)
      r.push({ delta: 4, tone: "good", text: `近 20 日股價上漲 ${fmt(pChg)}% 且融資減少 ${fmt(-mChg)}%，籌碼沉澱` });
    else if (mChg > 20) r.push({ delta: -3, tone: "bad", text: `近 20 日融資增加 ${fmt(mChg)}%，留意散戶追價` });
  } else if (margin?.marginToday != null && margin.marginPrev != null && bars.length > 1) {
    const diff = margin.marginToday - margin.marginPrev;
    const priceUp = bars.at(-1)!.close >= bars.at(-2)!.close;
    if (diff > 0 && !priceUp) r.push({ delta: -4, tone: "bad", text: `股價下跌但融資增加 ${fmt(diff, 0)} 張` });
    else if (diff < 0 && priceUp) r.push({ delta: 4, tone: "good", text: `股價上漲但融資減少 ${fmt(-diff, 0)} 張，籌碼較安定` });
  }
  if (margin?.marginToday && margin.marginLimit) {
    const usage = (margin.marginToday / margin.marginLimit) * 100;
    if (usage > 30) r.push({ delta: -4, tone: "bad", text: `融資使用率 ${fmt(usage)}%，偏高` });
  }

  // 籌碼集中度：20 日看主力方向（權重較高），5 日只在特別集中時加減分
  const DELTA_20: Record<number, number> = { 2: 8, 1: 5, 0: 0, [-1]: -5, [-2]: -8 };
  const DELTA_5: Record<number, number> = { 2: 4, 1: 4, 0: 0, [-1]: -4, [-2]: -4 };
  for (const [days, deltas] of [[20, DELTA_20], [5, DELTA_5]] as const) {
    const p = brokers?.periods.find((x) => x.days === days);
    if (!p || p.concentrationPct === null) continue;
    const c = p.concentrationPct;
    const delta = deltas[concentrationLevel(days, c)];
    const pct = `${c > 0 ? "+" : ""}${fmt(c)}%`;
    if (delta > 0) r.push({ delta, tone: "good", text: `近 ${days} 日券商分點籌碼集中度 ${pct}，買超集中在少數分點，主力偏向吃貨` });
    else if (delta < 0) r.push({ delta, tone: "bad", text: `近 ${days} 日券商分點籌碼集中度 ${pct}，賣超集中在少數分點，主力偏向出貨` });
    else if (days === 20) r.push({ delta: 0, tone: "neutral", text: `近 20 日券商分點籌碼集中度 ${pct}，沒有明顯主力方向` });
  }

  // 分點操作風格：隔日沖買盤、長線資金動向、短線籌碼比例
  for (const sig of brokers?.signals ?? []) r.push(sig);

  if (tdcc.length >= 2) {
    const diff = round(tdcc[0].bigHolderPct - tdcc[1].bigHolderPct);
    if (diff >= 0.3) r.push({ delta: 8, tone: "good", text: `千張大戶持股比例較前週增加 ${diff} 個百分點` });
    else if (diff <= -0.3) r.push({ delta: -8, tone: "bad", text: `千張大戶持股比例較前週減少 ${-diff} 個百分點` });
    else r.push({ delta: 0, tone: "neutral", text: `千張大戶持股比例與前週相近（${diff >= 0 ? "+" : ""}${diff}）` });
  } else if (tdcc.length === 1) {
    r.push({
      delta: 0,
      tone: "neutral",
      text: `千張大戶持股 ${tdcc[0].bigHolderPct}%（集保開放資料只提供最新一週，週變化會隨時間累積）`,
    });
  }

  return {
    source,
    institutional,
    sum,
    sums,
    foreignStreak,
    trustStreak,
    margin,
    marginHistory,
    foreignRatio,
    tdcc,
    score: makeScore(50, r),
  };
}

// ───────────────────────── 進場價格評估 ─────────────────────────

/** 備援：過去 12 個月每月最後一個交易日的本益比（證交所） */
async function monthEndValuations(code: string, tradingDates: Set<string>) {
  const { y, m } = taipeiToday();
  const out: { date: string; pe: number | null; pb: number | null }[] = [];
  for (let i = 12; i >= 1; i--) {
    const lastDay = new Date(Date.UTC(y, m - 1 - i + 1, 0)); // 該月最後一天
    const ym = lastDay.toISOString().slice(0, 7);
    const known = [...tradingDates].filter((d) => d.startsWith(ym)).sort().at(-1);
    const candidates: string[] = [];
    if (known) candidates.push(known);
    else {
      for (let back = 0; candidates.length < 4 && back < 10; back++) {
        const dt = new Date(lastDay.getTime() - back * 86_400_000);
        const dow = dt.getUTCDay();
        if (dow !== 0 && dow !== 6) candidates.push(dt.toISOString().slice(0, 10));
      }
    }
    for (const date of candidates) {
      const day = await getValuationsByDate(date);
      if (day) {
        out.push({ date, pe: day[code]?.pe ?? null, pb: day[code]?.pb ?? null });
        break;
      }
    }
  }
  return out;
}

/** 本益比 / 淨值比歷史：優先 FinMind 近 3 年每日資料，失敗時改用證交所 12 個月月底資料 */
async function getValuationHistory(code: string, bars: PriceBar[]) {
  try {
    const per = await getFmPer(code);
    const { y, m, d } = taipeiToday();
    const from = new Date(Date.UTC(y - 3, m - 1, d)).toISOString().slice(0, 10);
    const rows = per.filter((p) => p.date >= from);
    if (rows.length >= 60) {
      return {
        source: "FinMind" as Source,
        label: "近 3 年",
        rows: rows.map((p) => ({ date: p.date, pe: p.pe, pb: p.pb })),
        bandRule: "P20 / P50 / P80",
        band: (values: number[]): Band | null =>
          values.length >= 20
            ? { low: percentile(values, 0.2), mid: percentile(values, 0.5), high: percentile(values, 0.8), current: null }
            : null,
      };
    }
  } catch (error) {
    warnFallback("本益比歷史", error);
  }
  const rows = await monthEndValuations(code, new Set(bars.map((b) => b.date)));
  return {
    source: "證交所" as Source,
    label: "近 12 個月",
    rows,
    bandRule: "低 / 中位 / 高",
    band: (values: number[]): Band | null =>
      values.length >= 3
        ? { low: Math.min(...values), mid: median(values)!, high: Math.max(...values), current: null }
        : null,
  };
}

export async function getEntryReport(code: string): Promise<EntryReport> {
  const [overview, fundamental, technical, { bars }] = await Promise.all([
    getOverview(code),
    getFundamentalReport(code),
    getTechnicalReport(code),
    getPriceBars(code),
  ]);
  const close = technical.close;
  const history = await getValuationHistory(code, bars);
  const currentPe = overview.valuation?.pe ?? history.rows.at(-1)?.pe ?? null;
  const currentPb = overview.valuation?.pb ?? history.rows.at(-1)?.pb ?? null;
  const yieldPct = overview.valuation?.yield ?? null;

  const peValues = [...history.rows.map((p) => p.pe), currentPe].filter((v): v is number => v !== null && v > 0);
  const pbValues = [...history.rows.map((p) => p.pb), currentPb].filter((v): v is number => v !== null && v > 0);
  const peBand = history.band(peValues);
  const pbBand = history.band(pbValues);
  if (peBand) peBand.current = currentPe;
  if (pbBand) pbBand.current = currentPb;

  const notes: string[] = [];
  const methods: ValuationMethod[] = [];

  const epsTtm = fundamental.epsTtm;
  if (epsTtm && epsTtm > 0 && peBand) {
    methods.push({
      key: "pe",
      name: "本益比法",
      basis: `近四季 EPS ${epsTtm} 元 × ${history.label}本益比 ${history.bandRule}（${fmt(peBand.low)} / ${fmt(peBand.mid)} / ${fmt(peBand.high)} 倍）`,
      cheap: round(epsTtm * peBand.low),
      fair: round(epsTtm * peBand.mid),
      expensive: round(epsTtm * peBand.high),
      included: true,
    });
  } else {
    notes.push("近四季 EPS 為負或無本益比資料，未使用本益比法。");
  }

  const bvps = fundamental.bvps ?? (currentPb ? round(close / currentPb) : null);
  if (bvps && bvps > 0 && pbBand) {
    methods.push({
      key: "pb",
      name: "股價淨值比法",
      basis: `每股淨值 ${bvps} 元 × ${history.label}股價淨值比 ${history.bandRule}（${fmt(pbBand.low, 2)} / ${fmt(pbBand.mid, 2)} / ${fmt(pbBand.high, 2)} 倍）`,
      cheap: round(bvps * pbBand.low),
      fair: round(bvps * pbBand.mid),
      expensive: round(bvps * pbBand.high),
      included: true,
    });
  }

  const div = fundamental.avgCashDividend3y ?? fundamental.annualCashDividend;
  if (div && div > 0) {
    const included = (yieldPct ?? 0) >= 3;
    const basisLabel = fundamental.avgCashDividend3y ? "近 3 年平均現金股利" : "近一年現金股利";
    methods.push({
      key: "yield",
      name: "殖利率法",
      basis: `${basisLabel} ${div} 元 ÷ 殖利率（6% / 5% / 4%）`,
      cheap: round(div / 0.06),
      fair: round(div / 0.05),
      expensive: round(div / 0.04),
      included,
      note: included
        ? undefined
        : `目前殖利率 ${yieldPct ?? "—"}% 低於 3%，屬成長型而非存股型，僅供參考、不納入綜合估價`,
    });
  }

  const used = methods.filter((mm) => mm.included);
  const cheap = used.length ? round(median(used.map((mm) => mm.cheap))!) : null;
  const fair = used.length ? round(median(used.map((mm) => mm.fair))!) : null;
  const expensive = used.length ? round(median(used.map((mm) => mm.expensive))!) : null;

  let status: EntryReport["status"];
  if (cheap === null || fair === null || expensive === null) {
    status = { label: "無法估價", tone: "neutral", detail: "缺少可用的估價方法，以下僅以技術面支撐參考" };
  } else if (close <= cheap) {
    status = { label: "便宜", tone: "good", detail: `現價 ${fmt(close, 2)} 低於便宜價 ${fmt(cheap, 2)}` };
  } else if (close <= fair) {
    status = { label: "合理偏低", tone: "good", detail: `現價介於便宜價與合理價之間` };
  } else if (close <= expensive) {
    status = { label: "合理偏高", tone: "neutral", detail: `現價介於合理價與昂貴價之間` };
  } else {
    status = { label: "昂貴", tone: "bad", detail: `現價 ${fmt(close, 2)} 高於昂貴價 ${fmt(expensive, 2)}` };
  }

  const supportPrices = technical.supports.map((s) => s.price);
  let entry1: number | null;
  let entry2: number | null;
  if (fair !== null && cheap !== null) {
    if (close <= fair) entry1 = close;
    else entry1 = supportPrices.find((p) => p <= fair) ?? fair;
    entry2 = cheap < entry1 ? cheap : (supportPrices.find((p) => p < entry1!) ?? entry1 * 0.95);
  } else {
    entry1 = supportPrices[0] ?? null;
    entry2 = supportPrices[1] ?? (entry1 !== null ? entry1 * 0.95 : null);
  }
  const stopLoss = entry2 !== null ? Math.min(entry2, technical.low60) * 0.93 : null;

  // ── 出場：停利目標 ──
  // 目標價至少要比參考進場價高 5%、比現價高 2%，避免「一買就到停利」
  const ref = entry1 ?? close;
  const floor = Math.max(ref * 1.05, close * 1.02);
  const resistanceAbove = (min: number) => technical.resistances.find((l) => l.price >= min)?.price ?? null;
  const valuationTargets = [fair, expensive].filter((v): v is number => v !== null && v >= floor);
  const exit1Raw = valuationTargets[0] ?? resistanceAbove(floor) ?? floor * 1.05;
  const exit2Raw =
    valuationTargets.find((v) => v >= exit1Raw * 1.05) ?? resistanceAbove(exit1Raw * 1.05) ?? exit1Raw * 1.1;
  const exit1 = tickRound(exit1Raw);
  const exit2 = tickRound(exit2Raw);

  // ── 出場：移動停利（月線或近 60 日高點回落 10%，取較高且低於現價者）──
  const trailCandidates = [
    { price: technical.ma.ma20, basis: "跌破 20 日均線（月線）" },
    { price: technical.high60 * 0.9, basis: "自近 60 日高點回落 10%" },
  ].filter((c): c is { price: number; basis: string } => c.price !== null && c.price < close);
  const trail = trailCandidates.sort((a, b) => b.price - a.price)[0] ?? null;

  const e1 = entry1 !== null ? tickRound(entry1) : null;
  const sl = stopLoss !== null ? tickRound(stopLoss) : null;
  // 報酬風險比：兩批等量進場的平均成本，對上兩段等量停利的平均賣價與停損
  const e2 = entry2 !== null ? tickRound(entry2) : null;
  const avgCost = e1 !== null ? (e2 !== null ? (e1 + e2) / 2 : e1) : null;
  const avgExit = (exit1 + exit2) / 2;
  const riskReward =
    avgCost !== null && sl !== null && avgCost > sl && avgExit > avgCost
      ? round((avgExit - avgCost) / (avgCost - sl), 1)
      : null;

  // ── 出場：給目前持有者的建議 ──
  const trailText = trail ? `收盤${trail.basis}（${fmt(trail.price, 2)}）出場` : "股價已低於月線或自高點回落逾 10%，短線偏弱，反彈不過月線宜減碼";
  let exitAdvice: EntryReport["exitAdvice"];
  if (expensive !== null && close >= expensive) {
    exitAdvice = {
      label: "分批減碼",
      tone: "bad",
      detail: `現價已達昂貴價 ${fmt(expensive, 2)}，持有者可分批獲利了結；剩餘部位以移動停利保護，${trailText}。`,
    };
  } else if (fair !== null && close >= fair) {
    exitAdvice = {
      label: "續抱、設好停利",
      tone: "neutral",
      detail: `現價高於合理價 ${fmt(fair, 2)}，可抱往昂貴價 ${fmt(expensive!, 2)} 附近分批停利；${trailText}。`,
    };
  } else if (fair !== null) {
    exitAdvice = {
      label: "續抱",
      tone: "good",
      detail: `現價低於合理價 ${fmt(fair, 2)}，尚未進入停利區；第一停利看 ${fmt(exit1, 2)}${sl !== null ? `，跌破停損 ${fmt(sl, 2)} 全數出場` : ""}。`,
    };
  } else {
    exitAdvice = {
      label: "依技術面",
      tone: "neutral",
      detail: `缺少估價依據，停利以上方壓力 ${fmt(exit1, 2)} 為參考；${trailText}。`,
    };
  }

  notes.push("進場價 = 估價方法與技術面支撐的交集；第一批在合理價以下的最近支撐，第二批在便宜價附近。");
  notes.push("停損參考 = 第二批進場價與近 60 日低點取較低者，再下修 7%。");
  notes.push(
    "停利目標 = 合理價、昂貴價中，比參考進場價高 5% 以上且高於現價者；不足時改用上方技術壓力。第一停利賣出約一半，第二停利出清。",
  );
  notes.push("報酬風險比 = （兩段停利平均價 − 兩批進場平均成本）÷（平均成本 − 停損價），大於 2 較值得進場。");
  notes.push("移動停利 = 20 日均線與近 60 日高點回落 10% 取較高者，收盤跌破代表趨勢轉弱，用來保護已有獲利。");
  notes.push(
    history.source === "FinMind"
      ? "本益比、股價淨值比區間取近 3 年每日資料的第 20 / 50 / 80 百分位，避免極端值影響（FinMind）。"
      : "本益比、股價淨值比區間取近 12 個月每月最後一個交易日（證交所）。",
  );

  // 圖表用：每週取一筆，降低傳輸量
  const peHistory =
    history.rows.length > 200 ? history.rows.filter((_, i, arr) => i % 5 === 0 || i === arr.length - 1) : history.rows;

  return {
    source: history.source,
    close,
    closeDate: technical.lastDate,
    methods,
    cheap,
    fair,
    expensive,
    status,
    entry1: e1,
    entry2: e2,
    stopLoss: sl,
    exit1,
    exit2,
    trailingStop: trail ? tickRound(trail.price) : null,
    trailingBasis: trail?.basis ?? null,
    riskReward,
    exitAdvice,
    peBand: peBand && { ...peBand, low: round(peBand.low), mid: round(peBand.mid), high: round(peBand.high) },
    pbBand: pbBand && { ...pbBand, low: round(pbBand.low), mid: round(pbBand.mid), high: round(pbBand.high) },
    peHistory,
    historyLabel: history.label,
    notes,
  };
}

// ───────────────────────── 新聞 ─────────────────────────

export async function getNewsReport(code: string) {
  const overview = await getOverview(code);
  // 「世芯-KY」「國巨*」這類名稱，新聞標題通常只寫「世芯」「國巨」
  const name = overview.name.replace(/-KY$|-DR$|\*$/i, "").trim();
  const { items, errors } = await getStockNews(code, name);
  // generatedAt：用來計算「幾小時前」（頁面在請求時才產生，不會被預先渲染）
  return { code, name, items, errors, generatedAt: Date.now() };
}