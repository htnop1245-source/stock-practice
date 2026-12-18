// FinMind 個股資料集。全部都是「單一股票、多日期」查詢（免費會員可用），
// 結果轉成精簡格式後存入 MongoDB 快取。

import { cached, DAY, HOUR, MINUTE } from "@/lib/twse/cache";
import { taipeiToday } from "@/lib/twse/parse";
import type { PriceBar } from "@/lib/twse/types";
import { finmind } from "./client";

/** 從今天往前推 days 天的 ISO 日期 */
function daysAgo(days: number): string {
  const { y, m, d } = taipeiToday();
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

/** "2026-09-30" → "2026Q3" */
function quarterLabel(date: string): string {
  return `${date.slice(0, 4)}Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
}

type TypeValueRow = { date: string; stock_id: string; type: string; value: number };

function groupByDate(rows: TypeValueRow[]): Map<string, Record<string, number>> {
  const map = new Map<string, Record<string, number>>();
  for (const r of rows) {
    if (!map.has(r.date)) map.set(r.date, {});
    map.get(r.date)![r.type] = r.value;
  }
  return new Map([...map.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

const pickNum = (rec: Record<string, number>, keys: string[]): number | null => {
  for (const k of keys) if (typeof rec[k] === "number" && Number.isFinite(rec[k])) return rec[k];
  return null;
};

// ───────────────────────── 股票清單（含上櫃、興櫃） ─────────────────────────

export type FmStockInfo = { code: string; name: string; industry: string; market: string };

export function getStockInfoList(): Promise<Record<string, FmStockInfo>> {
  return cached("finmind:info", DAY, async () => {
    const rows = await finmind<{ stock_id: string; stock_name: string; industry_category: string; type: string; date: string }>(
      "TaiwanStockInfo",
    );
    const map: Record<string, FmStockInfo> = {};
    for (const r of rows) {
      const existing = map[r.stock_id];
      // 同一檔可能有多個產業分類（例如「半導體業」與「電子工業」），保留較細的分類
      if (existing && r.industry_category === "電子工業") continue;
      map[r.stock_id] = {
        code: r.stock_id,
        name: r.stock_name,
        industry: r.industry_category,
        market: r.type === "twse" ? "上市" : r.type === "tpex" ? "上櫃" : r.type === "emerging" ? "興櫃" : r.type,
      };
    }
    return map;
  });
}

// ───────────────────────── 技術面 ─────────────────────────

/** 日 K（約 400 個日曆天 ≈ 270 個交易日） */
export function getFmPrices(code: string): Promise<PriceBar[]> {
  return cached(`finmind:price:${code}`, 20 * MINUTE, async () => {
    const rows = await finmind<{
      date: string;
      open: number;
      max: number;
      min: number;
      close: number;
      Trading_Volume: number;
      Trading_money: number;
    }>("TaiwanStockPrice", { dataId: code, startDate: daysAgo(400) });
    return rows
      .filter((r) => r.close > 0 && r.open > 0) // 0 代表當日無成交價
      .map((r) => ({
        date: r.date,
        open: r.open,
        high: r.max,
        low: r.min,
        close: r.close,
        volume: r.Trading_Volume,
        value: r.Trading_money,
      }));
  });
}

export type FmPer = { date: string; pe: number | null; pb: number | null; yield: number | null };

/** 每日本益比、股價淨值比、殖利率（近 5 年） */
export function getFmPer(code: string): Promise<FmPer[]> {
  return cached(`finmind:per:${code}`, 6 * HOUR, async () => {
    const rows = await finmind<{ date: string; PER: number; PBR: number; dividend_yield: number }>(
      "TaiwanStockPER",
      { dataId: code, startDate: daysAgo(365 * 5) },
    );
    return rows.map((r) => ({
      date: r.date,
      pe: r.PER > 0 ? r.PER : null,
      pb: r.PBR > 0 ? r.PBR : null,
      yield: r.dividend_yield >= 0 ? r.dividend_yield : null,
    }));
  });
}

// ───────────────────────── 基本面 ─────────────────────────

export type FmQuarter = {
  date: string; // 季底日期
  label: string; // 2026Q3
  eps: number | null;
  revenue: number | null; // 元（單季）
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null; // 歸屬母公司
};

/** 綜合損益表（單季，近 5 年） */
export function getFmIncome(code: string): Promise<FmQuarter[]> {
  return cached(`finmind:income:${code}`, 12 * HOUR, async () => {
    const rows = await finmind<TypeValueRow>("TaiwanStockFinancialStatements", {
      dataId: code,
      startDate: daysAgo(365 * 5 + 100),
    });
    return [...groupByDate(rows).entries()].map(([date, v]) => ({
      date,
      label: quarterLabel(date),
      eps: pickNum(v, ["EPS"]),
      revenue: pickNum(v, ["Revenue"]),
      grossProfit: pickNum(v, ["GrossProfit"]),
      operatingIncome: pickNum(v, ["OperatingIncome"]),
      netIncome: pickNum(v, ["EquityAttributableToOwnersOfParent", "IncomeAfterTaxes", "IncomeAfterTax"]),
    }));
  });
}

export type FmBalance = {
  date: string;
  totalAssets: number | null;
  liabilities: number | null;
  equityParent: number | null;
  currentAssets: number | null;
  currentLiabilities: number | null;
  cash: number | null;
  inventories: number | null;
};

/** 資產負債表（每季，近 3 年） */
export function getFmBalance(code: string): Promise<FmBalance[]> {
  return cached(`finmind:balance:${code}`, 12 * HOUR, async () => {
    const rows = await finmind<TypeValueRow>("TaiwanStockBalanceSheet", {
      dataId: code,
      startDate: daysAgo(365 * 3),
    });
    return [...groupByDate(rows).entries()].map(([date, v]) => ({
      date,
      totalAssets: pickNum(v, ["TotalAssets"]),
      liabilities: pickNum(v, ["Liabilities"]),
      equityParent: pickNum(v, ["EquityAttributableToOwnersOfParent", "Equity"]),
      currentAssets: pickNum(v, ["CurrentAssets"]),
      currentLiabilities: pickNum(v, ["CurrentLiabilities"]),
      cash: pickNum(v, ["CashAndCashEquivalents"]),
      inventories: pickNum(v, ["Inventories"]),
    }));
  });
}

export type FmCashFlow = { date: string; label: string; operating: number | null; capex: number | null };

/** 現金流量表（FinMind 為年初至今累計，這裡換算成單季） */
export function getFmCashFlow(code: string): Promise<FmCashFlow[]> {
  return cached(`finmind:cashflow:${code}`, 12 * HOUR, async () => {
    const rows = await finmind<TypeValueRow>("TaiwanStockCashFlowsStatement", {
      dataId: code,
      startDate: daysAgo(365 * 3 + 100),
    });
    const cumulative = [...groupByDate(rows).entries()].map(([date, v]) => ({
      date,
      operating: pickNum(v, ["CashFlowsFromOperatingActivities", "NetCashInflowFromOperatingActivities"]),
      capex: pickNum(v, ["PropertyAndPlantAndEquipment"]),
    }));
    return cumulative.map((q, i) => {
      const prev = cumulative[i - 1];
      const isQ1 = q.date.endsWith("-03-31");
      const hasPrevSameYear = prev !== undefined && prev.date.slice(0, 4) === q.date.slice(0, 4);
      // Q1 本身就是單季；其他季要減掉同年度前一季的累計值，缺前一季則無法換算
      const minus = (a: number | null, b: number | null | undefined) => {
        if (a === null) return null;
        if (isQ1) return a;
        if (!hasPrevSameYear || b === null || b === undefined) return null;
        return a - b;
      };
      return {
        date: q.date,
        label: quarterLabel(q.date),
        operating: minus(q.operating, prev?.operating),
        capex: minus(q.capex, prev?.capex),
      };
    });
  });
}

export type FmRevenue = { ym: string; revenue: number; yoyPct: number | null; momPct: number | null };

/** 月營收（近 3 年，計算年增率與月增率） */
export function getFmRevenue(code: string): Promise<FmRevenue[]> {
  return cached(`finmind:revenue:${code}`, 6 * HOUR, async () => {
    const rows = await finmind<{ revenue: number; revenue_month: number; revenue_year: number }>(
      "TaiwanStockMonthRevenue",
      { dataId: code, startDate: daysAgo(365 * 3 + 40) },
    );
    const byYm = new Map<string, number>();
    for (const r of rows) byYm.set(`${r.revenue_year}-${String(r.revenue_month).padStart(2, "0")}`, r.revenue);
    const yms = [...byYm.keys()].sort();
    const shift = (ym: string, months: number) => {
      const [y, m] = ym.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 + months, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    };
    const pct = (a: number, b: number | undefined) => (b ? Math.round(((a - b) / b) * 10000) / 100 : null);
    return yms.map((ym) => {
      const revenue = byYm.get(ym)!;
      return { ym, revenue, yoyPct: pct(revenue, byYm.get(shift(ym, -12))), momPct: pct(revenue, byYm.get(shift(ym, -1))) };
    });
  });
}

export type FmDividend = {
  period: string; // 例如 "115年第1季"、"114年"
  cash: number;
  stock: number;
  exDate: string | null;
  payDate: string | null;
  announceDate: string | null;
};

/** 股利政策（近 7 年） */
export function getFmDividends(code: string): Promise<FmDividend[]> {
  return cached(`finmind:dividend:${code}`, 12 * HOUR, async () => {
    const rows = await finmind<{
      year: string;
      CashEarningsDistribution: number;
      CashStatutorySurplus: number;
      StockEarningsDistribution: number;
      StockStatutorySurplus: number;
      CashExDividendTradingDate: string;
      StockExDividendTradingDate: string;
      CashDividendPaymentDate: string;
      AnnouncementDate: string;
    }>("TaiwanStockDividend", { dataId: code, startDate: daysAgo(365 * 7) });
    const round4 = (n: number) => Math.round(n * 10000) / 10000;
    return rows.map((r) => ({
      period: r.year,
      cash: round4((r.CashEarningsDistribution ?? 0) + (r.CashStatutorySurplus ?? 0)),
      stock: round4((r.StockEarningsDistribution ?? 0) + (r.StockStatutorySurplus ?? 0)),
      exDate: r.CashExDividendTradingDate || r.StockExDividendTradingDate || null,
      payDate: r.CashDividendPaymentDate || null,
      announceDate: r.AnnouncementDate || null,
    }));
  });
}

// ───────────────────────── 籌碼面 ─────────────────────────

export type FmInstitutional = { date: string; foreign: number; trust: number; dealer: number; total: number }; // 股

/** 三大法人買賣超（近 100 個日曆天） */
export function getFmInstitutional(code: string): Promise<FmInstitutional[]> {
  return cached(`finmind:inst:${code}`, 30 * MINUTE, async () => {
    const rows = await finmind<{ date: string; name: string; buy: number; sell: number }>(
      "TaiwanStockInstitutionalInvestorsBuySell",
      { dataId: code, startDate: daysAgo(100) },
    );
    const map = new Map<string, FmInstitutional>();
    for (const r of rows) {
      if (!map.has(r.date)) map.set(r.date, { date: r.date, foreign: 0, trust: 0, dealer: 0, total: 0 });
      const d = map.get(r.date)!;
      const net = (r.buy ?? 0) - (r.sell ?? 0);
      if (r.name === "Foreign_Investor" || r.name === "Foreign_Dealer_Self") d.foreign += net;
      else if (r.name === "Investment_Trust") d.trust += net;
      else if (r.name === "Dealer_self" || r.name === "Dealer_Hedging" || r.name === "Dealer") d.dealer += net;
      else continue;
      d.total += net;
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  });
}

export type FmMargin = {
  date: string;
  marginBalance: number; // 張
  marginLimit: number;
  shortBalance: number;
  marginBuy: number;
  marginSell: number;
};

/** 融資融券（近 100 個日曆天） */
export function getFmMargin(code: string): Promise<FmMargin[]> {
  return cached(`finmind:margin:${code}`, 30 * MINUTE, async () => {
    const rows = await finmind<{
      date: string;
      MarginPurchaseTodayBalance: number;
      MarginPurchaseLimit: number;
      ShortSaleTodayBalance: number;
      MarginPurchaseBuy: number;
      MarginPurchaseSell: number;
    }>("TaiwanStockMarginPurchaseShortSale", { dataId: code, startDate: daysAgo(100) });
    return rows.map((r) => ({
      date: r.date,
      marginBalance: r.MarginPurchaseTodayBalance,
      marginLimit: r.MarginPurchaseLimit,
      shortBalance: r.ShortSaleTodayBalance,
      marginBuy: r.MarginPurchaseBuy,
      marginSell: r.MarginPurchaseSell,
    }));
  });
}

export type FmShareholding = { date: string; foreignRatio: number; sharesIssued: number };

/** 外資持股比例（近 100 個日曆天） */
export function getFmShareholding(code: string): Promise<FmShareholding[]> {
  return cached(`finmind:holding:${code}`, 6 * HOUR, async () => {
    const rows = await finmind<{ date: string; ForeignInvestmentSharesRatio: number; NumberOfSharesIssued: number }>(
      "TaiwanStockShareholding",
      { dataId: code, startDate: daysAgo(100) },
    );
    return rows.map((r) => ({
      date: r.date,
      foreignRatio: r.ForeignInvestmentSharesRatio,
      sharesIssued: r.NumberOfSharesIssued,
    }));
  });
}
