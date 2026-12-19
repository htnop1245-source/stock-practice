// 證券櫃檯買賣中心（櫃買中心）OpenAPI：上櫃股票的全市場資料。不需要 token。
// 欄位格式與證交所大致相同，轉成同樣的型別，方便和上市資料合併使用。

import { cached, DAY, HOUR, MARKET_SWR, MINUTE } from "./cache";
import { fetchJson } from "./http";
import { num, rocToIso, rocYmToIso } from "./parse";
import type { Company, MonthlyRevenue, Quote, Valuation } from "./types";

const TPEX = "https://www.tpex.org.tw/openapi/v1";

type Row = Record<string, string>;

function byCode<T extends { code: string }>(items: T[]): Record<string, T> {
  const map: Record<string, T> = {};
  for (const item of items) map[item.code] = item;
  return map;
}

/** 只保留股票與 ETF（排除權證、可轉債等） */
const isEquityCode = (code: string) => /^\d{4}$/.test(code) || /^00\d{2,4}[A-Z]?$/.test(code);

/** 上櫃股票每日收盤行情（最近一個交易日） */
export function getTpexQuotes(): Promise<Record<string, Quote>> {
  return cached("tpex:quotes", 20 * MINUTE, async () => {
    const rows = await fetchJson<Row[]>(`${TPEX}/tpex_mainboard_daily_close_quotes`, 60_000);
    return byCode(
      rows
        .filter((r) => isEquityCode(r.SecuritiesCompanyCode.trim()))
        .map((r) => ({
          code: r.SecuritiesCompanyCode.trim(),
          name: r.CompanyName.trim(),
          date: rocToIso(r.Date),
          open: num(r.Open),
          high: num(r.High),
          low: num(r.Low),
          close: num(r.Close),
          change: num(r.Change),
          volume: num(r.TradingShares),
          value: num(r.TransactionAmount),
          transactions: num(r.TransactionNumber),
        })),
    );
  }, MARKET_SWR);
}

/** 上櫃股票本益比、殖利率、股價淨值比 */
export function getTpexValuations(): Promise<Record<string, Valuation>> {
  return cached("tpex:valuations", 20 * MINUTE, async () => {
    const rows = await fetchJson<Row[]>(`${TPEX}/tpex_mainboard_peratio_analysis`, 60_000);
    return byCode(
      rows.map((r) => {
        const pe = num(r.PriceEarningRatio);
        return {
          code: r.SecuritiesCompanyCode.trim(),
          pe: pe !== null && pe > 0 ? pe : null,
          yield: num(r.YieldRatio),
          pb: num(r.PriceBookRatio),
        };
      }),
    );
  }, MARKET_SWR);
}

/** 上櫃公司基本資料 */
export function getTpexCompanies(): Promise<Record<string, Company>> {
  return cached("tpex:companies", DAY, async () => {
    const rows = await fetchJson<Row[]>(`${TPEX}/mopsfin_t187ap03_O`, 60_000);
    return byCode(
      rows.map((r) => ({
        code: r.SecuritiesCompanyCode.trim(),
        shortName: (r.CompanyAbbreviation ?? "").trim(),
        fullName: (r.CompanyName ?? "").trim(),
        industryCode: (r.SecuritiesIndustryCode ?? "").trim(),
        listedDate: r.DateOfListing ? r.DateOfListing.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") : null,
        capital: num(r["Paidin.Capital.NTDollars"]),
        shares: num(r.IssueShares),
        chairman: (r.Chairman ?? "").trim(),
        website: (r.WebAddress ?? "").trim(),
      })),
    );
  }, MARKET_SWR);
}

/** 上櫃公司每月營業收入（最近一個月；欄位與證交所 t187ap05_L 相同） */
export function getTpexRevenues(): Promise<Record<string, MonthlyRevenue>> {
  return cached("tpex:revenue", 6 * HOUR, async () => {
    const rows = await fetchJson<Row[]>(`${TPEX}/mopsfin_t187ap05_O`, 60_000);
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
