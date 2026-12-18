export type Quote = {
  code: string;
  name: string;
  date: string; // ISO
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  change: number | null;
  volume: number | null; // 股
  value: number | null; // 元
  transactions: number | null;
};

export type Valuation = { code: string; pe: number | null; yield: number | null; pb: number | null };

export type Company = {
  code: string;
  shortName: string;
  fullName: string;
  industryCode: string;
  listedDate: string | null;
  capital: number | null;
  shares: number | null;
  chairman: string;
  website: string;
};

export type MonthlyRevenue = {
  code: string;
  ym: string; // "2026-11"
  industry: string;
  revenue: number | null; // 千元
  momPct: number | null;
  yoyPct: number | null;
  cumRevenue: number | null;
  cumYoyPct: number | null;
  note: string;
};

export type IncomeStatement = {
  code: string;
  year: number; // 西元
  quarter: number;
  revenue: number | null; // 千元（累計）
  netIncomeParent: number | null; // 千元（累計）
  eps: number | null; // 累計
};

export type BalanceSheet = {
  code: string;
  year: number;
  quarter: number;
  totalAssets: number | null;
  totalLiabilities: number | null;
  equityParent: number | null;
  bvps: number | null;
};

export type ProfitAnalysis = {
  code: string;
  year: number;
  quarter: number;
  grossMargin: number | null;
  opMargin: number | null;
  pretaxMargin: number | null;
  netMargin: number | null;
};

export type Dividend = {
  code: string;
  period: string; // 例如 "115年 第3季"
  periodRange: string;
  progress: string;
  boardDate: string | null;
  cash: number; // 元/股
  stock: number; // 元/股
};

export type Margin = {
  code: string;
  marginBuy: number | null;
  marginSell: number | null;
  marginPrev: number | null;
  marginToday: number | null;
  marginLimit: number | null;
  shortSell: number | null;
  shortPrev: number | null;
  shortToday: number | null;
};

export type PriceBar = {
  date: string; // ISO
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // 股
  value: number;
};

export type Institutional = {
  foreign: number; // 股（外資 + 外資自營商）
  trust: number;
  dealer: number;
  total: number;
};

export type DailyValuation = { pe: number | null; pb: number | null; yield: number | null };

/** 集保股權分散表：level 1~15 為持股分級，16 差異數調整，17 合計 */
export type TdccWeek = {
  date: string; // ISO
  levels: { level: number; holders: number; shares: number; pct: number }[];
};
