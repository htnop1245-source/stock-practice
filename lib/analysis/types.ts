import type { Company, Margin, MonthlyRevenue, ProfitAnalysis, Quote, TdccWeek, Valuation } from "@/lib/twse/types";

export type Tone = "good" | "bad" | "neutral";
/** weight：這條理由對分數的影響幅度（加減分的絕對值），用來挑出重點 */
export type Reason = { text: string; tone: Tone; weight?: number };
export type Score = { score: number; reasons: Reason[] };

/** 資料來源標示 */
export type Source = "FinMind" | "證交所";

export type Overview = {
  code: string;
  name: string;
  industry: string;
  market: string; // 上市 / 上櫃 / 興櫃
  quote: Quote;
  valuation: Valuation | null;
  company: Company | null;
};

export type QuarterRow = {
  label: string; // 2026Q3
  eps: number | null;
  revenue: number | null; // 億元
  grossMargin: number | null;
  opMargin: number | null;
  netMargin: number | null;
};

export type RevenueRow = { ym: string; revenue: number; yoyPct: number | null; momPct: number | null }; // revenue：億元

export type DividendRow = {
  period: string;
  cash: number;
  stock: number;
  exDate: string | null;
  payDate: string | null;
};

export type DividendYear = { year: number; cash: number; stock: number }; // 依除息日所在年度彙總

export type FundamentalReport = {
  source: Source;
  revenue: MonthlyRevenue | null;
  statementPeriod: string | null; // "2026Q3"
  epsCumulative: number | null; // 今年累計
  epsAnnualized: number | null;
  epsTtm: number | null; // 近四季
  epsTtmPrev: number | null; // 前一個四季
  epsGrowthPct: number | null;
  roeAnnualized: number | null;
  debtRatio: number | null;
  currentRatio: number | null;
  bvps: number | null;
  profit: ProfitAnalysis | null;
  cashFlow: { operatingTtm: number | null; capexTtm: number | null; fcfTtm: number | null } | null; // 億元
  quarters: QuarterRow[]; // 舊到新
  revenueHistory: RevenueRow[]; // 舊到新
  dividends: DividendRow[]; // 新到舊
  dividendYears: DividendYear[]; // 新到舊
  annualCashDividend: number | null; // 近一年（依除息日）
  avgCashDividend3y: number | null; // 近 3 個完整年度平均
  isFinancial: boolean;
  score: Score;
};

export type ChartPoint = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // 張
  ma5: number | null;
  ma20: number | null;
  ma60: number | null;
  bbUpper: number | null;
  bbLower: number | null;
  k: number | null;
  d: number | null;
  rsi: number | null;
  dif: number | null;
  signal: number | null;
  hist: number | null;
};

export type TechnicalReport = {
  source: Source;
  lastDate: string;
  close: number;
  ma: { ma5: number | null; ma20: number | null; ma60: number | null; ma120: number | null; ma240: number | null };
  bb: { upper: number | null; mid: number | null; lower: number | null };
  rsi: number | null;
  k: number | null;
  d: number | null;
  macd: { dif: number | null; signal: number | null; hist: number | null };
  high60: number;
  low60: number;
  high250: number;
  low250: number;
  volumeRatio: number | null; // 今日量 / 20 日均量
  supports: { label: string; price: number }[];
  resistances: { label: string; price: number }[];
  chart: ChartPoint[];
  score: Score;
};

export type InstitutionalDay = {
  date: string;
  foreign: number; // 張
  trust: number;
  dealer: number;
  total: number;
};

export type InstitutionalSum = { foreign: number; trust: number; dealer: number; total: number };

export type ChipReport = {
  source: Source;
  institutional: InstitutionalDay[]; // 新到舊（最多 60 日）
  sum: InstitutionalSum; // 近 10 日
  sums: { days: number; sum: InstitutionalSum }[]; // 5 / 20 / 60 日
  foreignStreak: number; // 正數＝連買天數，負數＝連賣天數
  trustStreak: number;
  margin: Margin | null;
  marginHistory: { date: string; margin: number; short: number }[]; // 舊到新
  foreignRatio: { date: string; ratio: number }[]; // 舊到新
  tdcc: TdccSummary[]; // 新到舊
  score: Score;
};

export type TdccSummary = {
  date: string;
  holders: number;
  bigHolderPct: number; // 持股 > 1000 張
  over400Pct: number; // 持股 > 400 張
  retailPct: number; // 持股 ≤ 50 張
  levels: TdccWeek["levels"];
};

export type ValuationMethod = {
  key: "pe" | "pb" | "yield";
  name: string;
  basis: string;
  cheap: number;
  fair: number;
  expensive: number;
  included: boolean;
  note?: string;
};

export type Band = { low: number; mid: number; high: number; current: number | null };

export type EntryReport = {
  source: Source;
  close: number;
  closeDate: string;
  methods: ValuationMethod[];
  cheap: number | null;
  fair: number | null;
  expensive: number | null;
  status: { label: string; tone: Tone; detail: string };
  entry1: number | null;
  entry2: number | null;
  stopLoss: number | null;
  /** 第一停利：到價先賣出約一半 */
  exit1: number | null;
  /** 第二停利：到價出清剩餘部位 */
  exit2: number | null;
  /** 移動停利：持有者收盤跌破即出場，保護已有獲利 */
  trailingStop: number | null;
  trailingBasis: string | null;
  /** 報酬風險比 = (兩段停利平均 − 兩批進場平均成本) ÷ (平均成本 − 停損) */
  riskReward: number | null;
  /** 目前持有者的出場建議 */
  exitAdvice: { label: string; tone: Tone; detail: string };
  peBand: Band | null;
  pbBand: Band | null;
  peHistory: { date: string; pe: number | null; pb: number | null }[]; // 舊到新
  historyLabel: string; // 例如「近 3 年」
  notes: string[];
};
