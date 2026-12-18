// 指定交易日的全市場資料（上市＋上櫃），用來計算近一週族群表現。
//   上市每日收盤行情：證交所 MI_INDEX
//   上櫃每日收盤行情：櫃買中心 afterTrading/otc
//   上櫃三大法人：櫃買中心 insti/dailyTrade（上市三大法人沿用 sources.ts 的 T86）
// 過去日期的資料不會再變動，快取 1 年；當天資料快取 30 分鐘（盤後才陸續公布）。

import { cached, DAY, MINUTE } from "./cache";
import { fetchJson } from "./http";
import { isoToCompact, num, taipeiToday } from "./parse";
import { getInstitutionalByDate, getMonthlyPrices } from "./sources";
import type { Institutional } from "./types";

export type DailyBar = { close: number; value: number }; // value：成交金額（元）
type ByCode<T> = Record<string, T>;

const ttlFor = (iso: string) => (iso === taipeiToday().iso ? 30 * MINUTE : 365 * DAY);

/** 沒有資料時：當天代表尚未公布（回傳 null）；過去的交易日則視為暫時錯誤，丟出例外避免被長期快取 */
function noData(iso: string, what: string): null {
  if (iso === taipeiToday().iso) return null;
  throw new Error(`${what} ${iso} 沒有資料`);
}

/** 最近 n 個交易日（以台積電的成交日為準，依日期由舊到新） */
export async function getRecentTradingDates(n: number): Promise<string[]> {
  const { y, m } = taipeiToday();
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const yms = [
    `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`,
    `${y}-${String(m).padStart(2, "0")}`,
  ];
  const dates: string[] = [];
  for (const ym of yms) dates.push(...(await getMonthlyPrices("2330", ym)).map((b) => b.date));
  return [...new Set(dates)].sort().slice(-n);
}

type TwseMiIndex = { stat: string; tables?: { title?: string; fields?: string[]; data?: string[][] }[] };

/** 上市：某交易日全部股票收盤價與成交金額 */
export function getTwseDaily(iso: string): Promise<ByCode<DailyBar> | null> {
  return cached(`twse:mi-index:${iso}`, ttlFor(iso), async () => {
    const res = await fetchJson<TwseMiIndex>(
      `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${isoToCompact(iso)}&type=ALLBUT0999&response=json`,
    );
    const table = res.tables?.find((t) => t.fields?.includes("證券代號") && t.fields.includes("收盤價"));
    if (res.stat !== "OK" || !table?.data?.length) return noData(iso, "上市行情");
    const f = table.fields!;
    const iClose = f.indexOf("收盤價");
    const iValue = f.indexOf("成交金額");
    const map: ByCode<DailyBar> = {};
    for (const row of table.data) {
      const close = num(row[iClose]);
      if (close === null || close <= 0) continue; // 當日無成交
      map[row[0].trim()] = { close, value: num(row[iValue]) ?? 0 };
    }
    return map;
  });
}

type TpexTable = { stat: string; tables?: { fields?: string[]; data?: string[][] }[] };
const tpexDate = (iso: string) => encodeURIComponent(iso.replaceAll("-", "/"));

/** 上櫃：某交易日全部股票收盤價與成交金額 */
export function getTpexDaily(iso: string): Promise<ByCode<DailyBar> | null> {
  return cached(`tpex:daily:${iso}`, ttlFor(iso), async () => {
    const res = await fetchJson<TpexTable>(
      `https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=${tpexDate(iso)}&type=EW&response=json`,
    );
    const table = res.tables?.[0];
    if (res.stat?.toLowerCase() !== "ok" || !table?.data?.length) return noData(iso, "上櫃行情");
    const f = (table.fields ?? []).map((s) => s.trim());
    const iClose = f.indexOf("收盤");
    const iValue = f.findIndex((s) => s.startsWith("成交金額"));
    const map: ByCode<DailyBar> = {};
    for (const row of table.data) {
      const close = num(row[iClose]);
      if (close === null || close <= 0) continue;
      map[row[0].trim()] = { close, value: num(row[iValue]) ?? 0 };
    }
    return map;
  });
}

/**
 * 上櫃：某交易日三大法人買賣超（股）。
 * 欄位每 3 欄一組（買進、賣出、買賣超）：外資(不含自營)、外資自營商、外資合計、投信、
 * 自營商(自行買賣)、自營商(避險)、自營商合計，最後一欄為三大法人合計。
 */
export function getTpexInstitutional(iso: string): Promise<ByCode<Institutional> | null> {
  return cached(`tpex:insti:${iso}`, ttlFor(iso), async () => {
    const res = await fetchJson<TpexTable>(
      `https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date=${tpexDate(iso)}&response=json`,
    );
    const table = res.tables?.[0];
    if (res.stat?.toLowerCase() !== "ok" || !table?.data?.length) return noData(iso, "上櫃法人");
    const map: ByCode<Institutional> = {};
    for (const row of table.data) {
      if (row.length < 24) continue;
      map[row[0].trim()] = {
        foreign: num(row[10]) ?? 0,
        trust: num(row[13]) ?? 0,
        dealer: num(row[22]) ?? 0,
        total: num(row[23]) ?? 0,
      };
    }
    return map;
  });
}

/** 上市＋上櫃合併的某日行情與法人資料 */
export async function getMarketDay(iso: string, withInstitutional: boolean) {
  const [twse, tpex, twseInst, tpexInst] = await Promise.all([
    getTwseDaily(iso),
    getTpexDaily(iso),
    withInstitutional ? getInstitutionalByDate(iso) : null,
    withInstitutional ? getTpexInstitutional(iso) : null,
  ]);
  if (!twse && !tpex) return null;
  return {
    date: iso,
    bars: { ...tpex, ...twse } as ByCode<DailyBar>,
    inst: withInstitutional ? ({ ...tpexInst, ...twseInst } as ByCode<Institutional>) : null,
  };
}
