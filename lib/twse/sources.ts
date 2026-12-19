// 各公開資料來源的存取函式。全部都不需要 token。
//
// 1. 證交所 OpenAPI（openapi.twse.com.tw）：每日行情、本益比、融資融券
// 2. 公開資訊觀測站資料（同樣透過證交所 OpenAPI 的 t187ap* 資料集）：
//    公司基本資料、月營收、財報、營益分析、股利
// 3. 證交所網站 JSON（www.twse.com.tw）：個股月成交資訊、三大法人、歷史本益比
// 4. 集保結算所開放資料（opendata.tdcc.com.tw）：股權分散表
//
// 所有結果都經過 MongoDB 快取（lib/twse/cache.ts）。

import { getDb } from "@/lib/mongodb";
import { cached, DAY, HOUR, MARKET_SWR, MINUTE } from "./cache";
import { fetchJson, fetchText } from "./http";
import { isoToCompact, num, pick, rocToIso, rocYmToIso, taipeiToday } from "./parse";
import type {
  BalanceSheet,
  Company,
  DailyValuation,
  Dividend,
  IncomeStatement,
  Institutional,
  Margin,
  MonthlyRevenue,
  PriceBar,
  ProfitAnalysis,
  Quote,
  TdccWeek,
  Valuation,
} from "./types";

const OPENAPI = "https://openapi.twse.com.tw/v1";
const TWSE = "https://www.twse.com.tw/rwd/zh";

type Row = Record<string, string>;
type ByCode<T> = Record<string, T>;

function byCode<T extends { code: string }>(items: T[]): ByCode<T> {
  const map: ByCode<T> = {};
  for (const item of items) map[item.code] = item;
  return map;
}

// ───────────────────────── 證交所 OpenAPI：全市場資料 ─────────────────────────

/** 上市個股日成交資訊（最近一個交易日） */
export function getQuotes(): Promise<ByCode<Quote>> {
  return cached("twse:quotes", 20 * MINUTE, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/exchangeReport/STOCK_DAY_ALL`);
    return byCode(
      rows.map((r) => ({
        code: r.Code.trim(),
        name: r.Name.trim(),
        date: rocToIso(r.Date),
        open: num(r.OpeningPrice),
        high: num(r.HighestPrice),
        low: num(r.LowestPrice),
        close: num(r.ClosingPrice),
        change: num(r.Change),
        volume: num(r.TradeVolume),
        value: num(r.TradeValue),
        transactions: num(r.Transaction),
      })),
    );
  }, MARKET_SWR);
}

/** 上市個股本益比、殖利率、股價淨值比（最近一個交易日） */
export function getValuations(): Promise<ByCode<Valuation>> {
  return cached("twse:valuations", 20 * MINUTE, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/exchangeReport/BWIBBU_ALL`);
    return byCode(
      rows.map((r) => ({
        code: r.Code.trim(),
        pe: num(r.PEratio),
        yield: num(r.DividendYield),
        pb: num(r.PBratio),
      })),
    );
  }, MARKET_SWR);
}

/** 融資融券餘額（最近一個交易日，單位：張） */
export function getMargins(): Promise<ByCode<Margin>> {
  return cached("twse:margins", 20 * MINUTE, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/exchangeReport/MI_MARGN`);
    return byCode(
      rows.map((r) => ({
        code: r["股票代號"].trim(),
        marginBuy: num(r["融資買進"]),
        marginSell: num(r["融資賣出"]),
        marginPrev: num(r["融資前日餘額"]),
        marginToday: num(r["融資今日餘額"]),
        marginLimit: num(r["融資限額"]),
        shortSell: num(r["融券賣出"]),
        shortPrev: num(r["融券前日餘額"]),
        shortToday: num(r["融券今日餘額"]),
      })),
    );
  });
}

// ───────────────────────── 公開資訊觀測站資料集 ─────────────────────────

/** 上市公司基本資料 */
export function getCompanies(): Promise<ByCode<Company>> {
  return cached("mops:companies", DAY, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/opendata/t187ap03_L`);
    return byCode(
      rows.map((r) => ({
        code: r["公司代號"].trim(),
        shortName: (r["公司簡稱"] ?? "").trim(),
        fullName: (r["公司名稱"] ?? "").trim(),
        industryCode: (r["產業別"] ?? "").trim(),
        listedDate: r["上市日期"] ? r["上市日期"].replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") : null,
        capital: num(r["實收資本額"]),
        shares: num(r["已發行普通股數或TDR原股發行股數"]),
        chairman: (r["董事長"] ?? "").trim(),
        website: (r["網址"] ?? "").trim(),
      })),
    );
  }, MARKET_SWR);
}

/** 上市公司每月營業收入（最近一個月） */
export function getMonthlyRevenues(): Promise<ByCode<MonthlyRevenue>> {
  return cached("mops:revenue", 6 * HOUR, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/opendata/t187ap05_L`);
    return byCode(
      rows.map((r) => ({
        code: r["公司代號"].trim(),
        ym: rocYmToIso(r["資料年月"]),
        industry: (r["產業別"] ?? "").trim(),
        revenue: num(r["營業收入-當月營收"]),
        momPct: num(r["營業收入-上月比較增減(%)"]),
        yoyPct: num(r["營業收入-去年同月增減(%)"]),
        cumRevenue: num(r["累計營業收入-當月累計營收"]),
        cumYoyPct: num(r["累計營業收入-前期比較增減(%)"]),
        note: (r["備註"] ?? "").trim(),
      })),
    );
  }, MARKET_SWR);
}

const STATEMENT_TYPES = ["ci", "basi", "bd", "fh", "ins", "mim"] as const;

/** 上市公司綜合損益表（最近一季，累計數） */
export function getIncomeStatements(): Promise<ByCode<IncomeStatement>> {
  return cached("mops:income", 6 * HOUR, async () => {
    const lists = await Promise.all(
      STATEMENT_TYPES.map((t) => fetchJson<Row[]>(`${OPENAPI}/opendata/t187ap06_L_${t}`)),
    );
    return byCode(
      lists.flat().map((r) => ({
        code: r["公司代號"].trim(),
        year: Number(r["年度"]) + 1911,
        quarter: Number(r["季別"]),
        revenue: pick(r, ["營業收入", "收益", "收入", "淨收益", "利息淨收益"]),
        netIncomeParent: pick(r, [
          "淨利（淨損）歸屬於母公司業主",
          "淨利（損）歸屬於母公司業主",
          "本期淨利（淨損）",
          "本期稅後淨利（淨損）",
        ]),
        eps: pick(r, ["基本每股盈餘（元）"]),
      })),
    );
  });
}

/** 上市公司資產負債表（最近一季） */
export function getBalanceSheets(): Promise<ByCode<BalanceSheet>> {
  return cached("mops:balance", 6 * HOUR, async () => {
    const lists = await Promise.all(
      STATEMENT_TYPES.map((t) => fetchJson<Row[]>(`${OPENAPI}/opendata/t187ap07_L_${t}`)),
    );
    return byCode(
      lists.flat().map((r) => ({
        code: r["公司代號"].trim(),
        year: Number(r["年度"]) + 1911,
        quarter: Number(r["季別"]),
        totalAssets: pick(r, ["資產總計", "資產總額"]),
        totalLiabilities: pick(r, ["負債總計", "負債總額"]),
        equityParent: pick(r, [
          "歸屬於母公司業主之權益合計",
          "歸屬於母公司業主之權益",
          "權益總計",
          "權益總額",
        ]),
        bvps: pick(r, ["每股參考淨值"]),
      })),
    );
  });
}

/** 上市公司營益分析（毛利率、營益率、淨利率；累計） */
export function getProfitAnalyses(): Promise<ByCode<ProfitAnalysis>> {
  return cached("mops:profit", 6 * HOUR, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/opendata/t187ap17_L`);
    return byCode(
      rows.map((r) => ({
        code: r["公司代號"].trim(),
        year: Number(r["年度"]) + 1911,
        quarter: Number(r["季別"]),
        grossMargin: num(r["毛利率(%)(營業毛利)/(營業收入)"]),
        opMargin: num(r["營業利益率(%)(營業利益)/(營業收入)"]),
        pretaxMargin: num(r["稅前純益率(%)(稅前純益)/(營業收入)"]),
        netMargin: num(r["稅後純益率(%)(稅後純益)/(營業收入)"]),
      })),
    );
  });
}

/** 上市公司股利分派情形（同一公司可能有多筆，例如季配息） */
export function getDividends(): Promise<ByCode<Dividend[]>> {
  return cached("mops:dividends", 12 * HOUR, async () => {
    const rows = await fetchJson<Row[]>(`${OPENAPI}/opendata/t187ap45_L`);
    const map: ByCode<Dividend[]> = {};
    for (const r of rows) {
      const code = r["公司代號"].trim();
      const cash =
        (num(r["股東配發-盈餘分配之現金股利(元/股)"]) ?? 0) +
        (num(r["股東配發-法定盈餘公積發放之現金(元/股)"]) ?? 0) +
        (num(r["股東配發-資本公積發放之現金(元/股)"]) ?? 0);
      const stock =
        (num(r["股東配發-盈餘轉增資配股(元/股)"]) ?? 0) +
        (num(r["股東配發-法定盈餘公積轉增資配股(元/股)"]) ?? 0) +
        (num(r["股東配發-資本公積轉增資配股(元/股)"]) ?? 0);
      const board = r["董事會（擬議）股利分派日"]?.trim();
      (map[code] ??= []).push({
        code,
        period: `${r["股利年度"]}年 ${r["股利所屬年(季)度"] ?? ""}`.trim(),
        periodRange: (r["股利所屬期間"] ?? "").trim(),
        progress: (r["決議（擬議）進度"] ?? "").trim(),
        boardDate: board ? rocToIso(board) : null,
        cash: Math.round(cash * 10000) / 10000,
        stock: Math.round(stock * 10000) / 10000,
      });
    }
    return map;
  });
}

// ───────────────────────── 證交所網站：歷史資料 ─────────────────────────

type TwseTable = { stat: string; data?: string[][]; fields?: string[] };

/** 個股某月每日成交資訊；ym = "2026-12" */
export function getMonthlyPrices(code: string, ym: string): Promise<PriceBar[]> {
  const today = taipeiToday();
  const isCurrentMonth = ym === today.iso.slice(0, 7);
  const ttl = isCurrentMonth ? 20 * MINUTE : 365 * DAY;
  return cached(`twse:prices:${code}:${ym}`, ttl, async () => {
    const date = `${ym.replace("-", "")}01`;
    const res = await fetchJson<TwseTable>(
      `${TWSE}/afterTrading/STOCK_DAY?date=${date}&stockNo=${encodeURIComponent(code)}&response=json`,
    );
    if (res.stat !== "OK" || !res.data) return [];
    const bars: PriceBar[] = [];
    for (const row of res.data) {
      const [d, volume, value, open, high, low, close] = row;
      const o = num(open), h = num(high), l = num(low), c = num(close);
      // 停牌日價格為 "--"，略過
      if (o === null || h === null || l === null || c === null) continue;
      bars.push({ date: rocToIso(d), open: o, high: h, low: l, close: c, volume: num(volume) ?? 0, value: num(value) ?? 0 });
    }
    return bars;
  });
}

/** 個股最近 N 個月的日 K 資料（依日期排序） */
export async function getPriceHistory(code: string, months = 7): Promise<PriceBar[]> {
  const { y, m } = taipeiToday();
  const yms: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const date = new Date(Date.UTC(y, m - 1 - i, 1));
    yms.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  // 依序取得（http 層會節流），避免同時大量請求被證交所封鎖
  const all: PriceBar[] = [];
  for (const ym of yms) all.push(...(await getMonthlyPrices(code, ym)));
  return all.sort((a, b) => a.date.localeCompare(b.date));
}

/** 某交易日三大法人買賣超（全市場）。非交易日或尚未公布時回傳 null */
export function getInstitutionalByDate(isoDate: string): Promise<ByCode<Institutional> | null> {
  const isToday = isoDate === taipeiToday().iso;
  return cached(`twse:t86:${isoDate}`, isToday ? 30 * MINUTE : 365 * DAY, async () => {
    const res = await fetchJson<TwseTable>(
      `${TWSE}/fund/T86?date=${isoToCompact(isoDate)}&selectType=ALLBUT0999&response=json`,
    );
    if (res.stat !== "OK" || !res.data || !res.fields) return null;
    const idx = (name: string) => res.fields!.findIndex((f) => f.includes(name));
    const iForeign = idx("外陸資買賣超股數(不含外資自營商)");
    const iForeignDealer = idx("外資自營商買賣超股數");
    const iTrust = idx("投信買賣超股數");
    const iDealer = res.fields.findIndex((f) => f === "自營商買賣超股數");
    const iTotal = idx("三大法人買賣超股數");
    const map: ByCode<Institutional> = {};
    for (const row of res.data) {
      map[row[0].trim()] = {
        foreign: (num(row[iForeign]) ?? 0) + (num(row[iForeignDealer]) ?? 0),
        trust: num(row[iTrust]) ?? 0,
        dealer: num(row[iDealer]) ?? 0,
        total: num(row[iTotal]) ?? 0,
      };
    }
    return map;
  });
}

/** 某交易日全市場本益比、股價淨值比、殖利率。非交易日回傳 null */
export function getValuationsByDate(isoDate: string): Promise<ByCode<DailyValuation> | null> {
  const isToday = isoDate === taipeiToday().iso;
  return cached(`twse:bwibbu:${isoDate}`, isToday ? 30 * MINUTE : 365 * DAY, async () => {
    const res = await fetchJson<TwseTable>(
      `${TWSE}/afterTrading/BWIBBU_d?date=${isoToCompact(isoDate)}&selectType=ALL&response=json`,
    );
    if (res.stat !== "OK" || !res.data || !res.fields) return null;
    const iPe = res.fields.indexOf("本益比");
    const iPb = res.fields.indexOf("股價淨值比");
    const iYield = res.fields.findIndex((f) => f.startsWith("殖利率"));
    const map: ByCode<DailyValuation> = {};
    for (const row of res.data) {
      map[row[0].trim()] = { pe: num(row[iPe]), pb: num(row[iPb]), yield: num(row[iYield]) };
    }
    return map;
  });
}

// ───────────────────────── 集保結算所：股權分散表 ─────────────────────────

const TDCC_COLLECTION = "tdcc_distribution";

/**
 * 下載最新一週的集保股權分散表（全市場 CSV），寫入 MongoDB。
 * 開放資料只提供最新一週，所以每週寫入一次，歷史會隨時間累積。
 */
function syncTdcc(): Promise<string> {
  return cached("tdcc:latest-date", 6 * HOUR, async () => {
    const csv = await fetchText("https://opendata.tdcc.com.tw/getOD.ashx?id=1-5", 60_000);
    const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1);
    const grouped = new Map<string, TdccWeek>();
    let latest = "";
    for (const line of lines) {
      const cols = line.split(",");
      if (cols.length < 6) continue;
      const [rawDate, rawCode, level, holders, shares, pct] = cols;
      const date = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
      const code = rawCode.trim();
      latest = date > latest ? date : latest;
      const key = `${code}:${date}`;
      if (!grouped.has(key)) grouped.set(key, { date, levels: [] });
      grouped.get(key)!.levels.push({
        level: Number(level),
        holders: Number(holders),
        shares: Number(shares),
        pct: Number(pct),
      });
    }
    const db = await getDb();
    const col = db.collection<{ _id: string; code: string; date: string; levels: TdccWeek["levels"] }>(
      TDCC_COLLECTION,
    );
    await col.createIndex({ code: 1, date: -1 });
    const ops = [...grouped.entries()].map(([key, week]) => ({
      updateOne: {
        filter: { _id: key },
        update: { $set: { code: key.split(":")[0], date: week.date, levels: week.levels } },
        upsert: true,
      },
    }));
    for (let i = 0; i < ops.length; i += 2000) {
      await col.bulkWrite(ops.slice(i, i + 2000), { ordered: false });
    }
    return latest;
  });
}

/** 個股集保股權分散表（新到舊，最多 weeks 週） */
export async function getTdccHistory(code: string, weeks = 12): Promise<TdccWeek[]> {
  await syncTdcc();
  const db = await getDb();
  const docs = await db
    .collection<{ code: string; date: string; levels: TdccWeek["levels"] }>(TDCC_COLLECTION)
    .find({ code }, { projection: { _id: 0, date: 1, levels: 1 } })
    .sort({ date: -1 })
    .limit(weeks)
    .toArray();
  return docs.map((d) => ({ date: d.date, levels: [...d.levels].sort((a, b) => a.level - b.level) }));
}
