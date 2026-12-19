// 首頁大盤行情：加權指數、櫃買指數、台指期近月
//   指數：證交所基本市況報導（mis.twse.com.tw），盤中約 5 秒更新
//   台指期：期交所行情資訊網（mis.taifex.com.tw），分一般（日盤）與盤後（夜盤）交易時段；
//           即時行情無法取得時，改用期交所 OpenAPI 每日行情的最近一次日盤收盤價
// 即時資料只放在程序記憶體快取 20 秒，不寫入 MongoDB；某一項抓不到時沿用上一次成功的資料。

import { cached, MARKET_SWR, MINUTE } from "@/lib/twse/cache";
import { fetchJson } from "@/lib/twse/http";

export type MarketQuote = {
  id: "taiex" | "otc" | "txf";
  name: string;
  /** 補充說明，例如期貨合約月份、日盤／夜盤 */
  label: string | null;
  last: number | null;
  change: number | null;
  changePct: number | null;
  /** 行情時間，例如 "2026-12-18 13:33" */
  time: string | null;
};

const TTL_MS = 20_000;

const num = (s: string | undefined) => {
  if (!s || s === "-") return null;
  const n = Number(s.replaceAll(",", ""));
  return Number.isFinite(n) ? n : null;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
/** "20261218" → "20261219" */
const nextDay = (d: string) =>
  new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1)).toISOString().slice(0, 10).replaceAll("-", "");
const fmtDate = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

// ───────────── 指數（證交所 MIS） ─────────────

type MisItem = { c: string; d: string; t: string; z: string; y: string; o: string };

async function fetchIndices(): Promise<MarketQuote[]> {
  const res = await fetchJson<{ msgArray?: MisItem[] }>(
    "https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=tse_t00.tw%7Cotc_o00.tw&json=1&delay=0",
    { timeoutMs: 10_000 },
  );
  const items = res.msgArray ?? [];
  const build = (code: string, id: MarketQuote["id"], name: string): MarketQuote => {
    const it = items.find((x) => x.c === code);
    const prev = num(it?.y);
    const last = num(it?.z);
    const change = last !== null && prev ? round2(last - prev) : null;
    return {
      id,
      name,
      label: null,
      last,
      change,
      changePct: change !== null && prev ? round2((change / prev) * 100) : null,
      time: it ? `${fmtDate(it.d)} ${it.t.slice(0, 5)}` : null,
    };
  };
  return [build("t00", "taiex", "加權指數"), build("o00", "otc", "櫃買指數")];
}

// ───────────── 台指期近月（期交所 MIS） ─────────────

type TaifexQuote = {
  SymbolID: string;
  DispCName: string;
  CLastPrice: string;
  CRefPrice: string;
  CDiff: string;
  CDiffRate: string;
  CDate: string;
  CTime: string;
};

/** marketType "0"：一般交易時段（日盤）；"1"：盤後交易時段（夜盤） */
async function fetchNearMonth(marketType: "0" | "1"): Promise<TaifexQuote | null> {
  const res = await fetchJson<{ RtCode: string; RtData?: { QuoteList?: TaifexQuote[] } }>(
    "https://mis.taifex.com.tw/futures/api/getQuoteList",
    {
      method: "POST",
      timeoutMs: 10_000,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        MarketType: marketType,
        SymbolType: "F",
        KindID: "1",
        CID: "TXF",
        ExpireMonth: "",
        RowSize: "全部",
        PageNo: "",
        SortColumn: "",
        AscDesc: "A",
      }),
    },
  );
  // 清單依到期月份排序，第一筆是現貨指數（TXF-S / TXF-P），之後第一個期貨合約就是近月
  const list = (res.RtData?.QuoteList ?? []).filter((q) => /^TXF[A-Z]\d-[A-Z]$/.test(q.SymbolID));
  return list[0] ?? null;
}

/** 台北時間是否在日盤時段（週一至週五 08:45–13:45） */
function inDaySession(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  const weekday = get("weekday");
  return weekday !== "Sat" && weekday !== "Sun" && minutes >= 8 * 60 + 45 && minutes < 15 * 60;
}

async function fetchFuturesLive(): Promise<MarketQuote> {
  const [day, night] = await Promise.all([
    fetchNearMonth("0"),
    fetchNearMonth("1").catch(() => null),
  ]);
  // 日盤時段（含收盤後到 15:00 夜盤開盤前）顯示日盤；其他時間有夜盤成交就顯示夜盤
  const useNight = !inDaySession() && num(night?.CLastPrice) !== null;
  const q = useNight ? night : day;
  const time = q?.CTime ? `${q.CTime.slice(0, 2)}:${q.CTime.slice(2, 4)}` : null;
  // 夜盤的 CDate 是開盤那天；午夜之後（05:00 收盤前）成交的實際日期要加一天
  const date = q?.CDate ? (useNight && q.CTime && q.CTime < "150000" ? nextDay(q.CDate) : q.CDate) : null;
  // DispCName 例如「臺指期017」：前兩碼是月份、最後一碼是年份尾數
  const month = q ? Number(q.DispCName.match(/(\d{2})\d$/)?.[1]) : NaN;
  if (!q || num(q.CLastPrice) === null) throw new Error("期交所即時行情沒有台指期報價");
  return {
    id: "txf",
    name: "台指期近月",
    label: q ? `${month ? `${month} 月合約・` : ""}${useNight ? "夜盤" : "日盤"}` : null,
    last: num(q?.CLastPrice),
    change: num(q?.CDiff),
    changePct: num(q?.CDiffRate),
    time: date ? `${fmtDate(date)}${time ? ` ${time}` : ""}` : null,
  };
}

type DailyFutRow = Record<string, string>;
type DailyTx = { date: string; month: string; last: string; change: string; pct: string };

/** 期交所 OpenAPI 每日行情：台指期（TX）各月份的日盤收盤資料（盤後才更新，快取 30 分鐘） */
function getDailyTx(): Promise<DailyTx[]> {
  return cached("taifex:daily-tx", 30 * MINUTE, async () => {
    const rows = await fetchJson<DailyFutRow[]>("https://openapi.taifex.com.tw/v1/DailyMarketReportFut", { timeoutMs: 20_000 });
    // 報表中「盤後」那列是前一晚的夜盤（歸屬於這個交易日），比日盤舊，只取「一般」交易時段
    return rows
      .filter((r) => r.Contract === "TX" && r.TradingSession === "一般" && /^\d{6}$/.test(r["ContractMonth(Week)"]?.trim() ?? ""))
      .map((r) => ({
        date: r.Date,
        month: r["ContractMonth(Week)"].trim(),
        last: r.Last,
        change: r.Change,
        pct: r["%"],
      }));
  }, MARKET_SWR);
}

async function fetchFuturesDaily(): Promise<MarketQuote> {
  const list = await getDailyTx();
  const latest = list.map((r) => r.date).sort().at(-1);
  const q = list.filter((r) => r.date === latest).sort((a, b) => a.month.localeCompare(b.month))[0];
  if (!q || num(q.last) === null) throw new Error("期交所每日行情沒有台指期資料");
  return {
    id: "txf",
    name: "台指期近月",
    label: `${Number(q.month.slice(4, 6))} 月合約・日盤收盤`,
    last: num(q.last),
    change: num(q.change),
    changePct: num(q.pct.replace("%", "")),
    time: fmtDate(q.date),
  };
}

async function fetchFutures(): Promise<MarketQuote> {
  try {
    return await fetchFuturesLive();
  } catch (error) {
    console.warn("[market] 台指期即時行情無法取得，改用每日行情：", error instanceof Error ? error.message : error);
    return fetchFuturesDaily();
  }
}

// ───────────── 合併與快取 ─────────────

const empty = (id: MarketQuote["id"], name: string): MarketQuote => ({
  id,
  name,
  label: null,
  last: null,
  change: null,
  changePct: null,
  time: null,
});

async function load(previous: MarketQuote[] | undefined): Promise<MarketQuote[]> {
  const [indices, futures] = await Promise.allSettled([fetchIndices(), fetchFutures()]);
  if (indices.status === "rejected" && futures.status === "rejected") throw indices.reason;
  const fresh = [
    ...(indices.status === "fulfilled" ? indices.value : [empty("taiex", "加權指數"), empty("otc", "櫃買指數")]),
    futures.status === "fulfilled" ? futures.value : empty("txf", "台指期近月"),
  ];
  // 某一項這次抓不到（例如來源暫時故障）時，沿用上一次成功的資料，不要讓畫面變空白
  return fresh.map((q) => (q.last === null ? (previous?.find((p) => p.id === q.id && p.last !== null) ?? q) : q));
}

const globalForIndices = globalThis as typeof globalThis & {
  _indices?: { data: MarketQuote[]; at: number };
  _indicesInflight?: Promise<MarketQuote[]>;
};

export async function getMarketQuotes(): Promise<MarketQuote[]> {
  const hit = globalForIndices._indices;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  globalForIndices._indicesInflight ??= load(hit?.data)
    .then((data) => {
      globalForIndices._indices = { data, at: Date.now() };
      return data;
    })
    .catch((error) => {
      // 抓取失敗時沿用上一次的資料
      if (hit) return hit.data;
      throw error;
    })
    .finally(() => {
      globalForIndices._indicesInflight = undefined;
    });
  return globalForIndices._indicesInflight;
}
