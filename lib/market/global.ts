// 國際盤與夜盤：給個股綜合建議參考的「最新外部環境」
//
// 資料來源：
//   美股指數、那斯達克期貨、ADR、美元兌台幣：Yahoo Finance chart API（免金鑰；快取 10 分鐘）
//   台指期夜盤：期交所行情資訊網（盤後交易時段）；抓不到時沿用最後一次成功的資料，
//               從來沒成功過時改用期交所 OpenAPI 每日行情的「盤後」列
//
// 這些資料是「整體市場」的訊號：美股收盤與夜盤反映台股下一個交易日的開盤氣氛。

import { cached, DAY, MINUTE } from "@/lib/twse/cache";
import { fetchJson } from "@/lib/twse/http";

export type GlobalQuote = {
  id: string;
  name: string;
  last: number;
  change: number;
  changePct: number;
  /** 行情時間（台北時間），例如 "12/19 05:00" */
  time: string;
  note?: string;
};

export type NightSession = GlobalQuote & { contract: string; source: "即時" | "每日行情" };

export type AdrQuote = GlobalQuote & {
  symbol: string;
  ratio: number; // 1 股 ADR = ratio 股台股
  /** ADR 換算台幣後相對台股收盤的溢價 (%) */
  premiumPct: number | null;
};

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

const taipeiTime = (ms: number) =>
  new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));

// ───────────────────────── Yahoo ─────────────────────────

type YahooMeta = { regularMarketPrice?: number; chartPreviousClose?: number; regularMarketTime?: number };

async function yahooQuote(symbol: string, id: string, name: string): Promise<GlobalQuote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  const res = await fetchJson<{ chart?: { result?: { meta: YahooMeta }[] } }>(url, {
    timeoutMs: 10_000,
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  const m = res.chart?.result?.[0]?.meta;
  if (!m?.regularMarketPrice || !m.chartPreviousClose || !m.regularMarketTime) return null;
  const change = m.regularMarketPrice - m.chartPreviousClose;
  return {
    id,
    name,
    last: round(m.regularMarketPrice),
    change: round(change),
    changePct: round((change / m.chartPreviousClose) * 100),
    time: taipeiTime(m.regularMarketTime * 1000),
  };
}

const US_SYMBOLS = [
  { symbol: "^SOX", id: "sox", name: "費城半導體" },
  { symbol: "^IXIC", id: "nasdaq", name: "那斯達克" },
  { symbol: "^GSPC", id: "spx", name: "S&P 500" },
  { symbol: "^DJI", id: "dji", name: "道瓊" },
  { symbol: "NQ=F", id: "nqf", name: "那指期（即時）" },
  { symbol: "TWD=X", id: "usdtwd", name: "美元兌台幣" },
] as const;

/** 美股主要指數、那斯達克期貨與匯率（快取 10 分鐘，來源故障時沿用一天內的舊資料） */
export function getUsMarket(): Promise<GlobalQuote[]> {
  return cached(
    "global:us:v1",
    10 * MINUTE,
    async () => {
      const rows = await Promise.all(
        US_SYMBOLS.map((s) => yahooQuote(s.symbol, s.id, s.name).catch(() => null)),
      );
      const ok = rows.filter((r): r is GlobalQuote => r !== null);
      if (ok.length < 3) throw new Error("美股行情取得失敗");
      return ok;
    },
    { staleWhileRevalidate: DAY },
  );
}

// ───────────────────────── ADR ─────────────────────────

/** 有在美國掛牌 ADR 的台股：代號 → ADR 代號與換算股數 */
export const ADR_MAP: Record<string, { symbol: string; ratio: number }> = {
  "2330": { symbol: "TSM", ratio: 5 },
  "2303": { symbol: "UMC", ratio: 5 },
  "3711": { symbol: "ASX", ratio: 2 },
  "2412": { symbol: "CHT", ratio: 10 },
};

export async function getAdr(code: string, twClose: number | null): Promise<AdrQuote | null> {
  const adr = ADR_MAP[code];
  if (!adr) return null;
  const [q, us] = await Promise.all([
    cached(`global:adr:${adr.symbol}`, 10 * MINUTE, () => yahooQuote(adr.symbol, "adr", `${adr.symbol} ADR`), {
      staleWhileRevalidate: DAY,
    }),
    getUsMarket().catch(() => []),
  ]);
  if (!q) return null;
  const fx = us.find((u) => u.id === "usdtwd")?.last ?? null;
  const premiumPct = fx && twClose ? round(((q.last * fx) / adr.ratio / twClose - 1) * 100, 1) : null;
  return { ...q, symbol: adr.symbol, ratio: adr.ratio, premiumPct };
}

// ───────────────────────── 台指期夜盤 ─────────────────────────

type TaifexQuote = {
  SymbolID: string;
  DispCName: string;
  CLastPrice: string;
  CDiff: string;
  CDiffRate: string;
  CDate: string;
  CTime: string;
};

const num = (s: string | undefined) => {
  if (!s || s === "-" || s === "NULL") return null;
  const n = Number(s.replaceAll(",", "").replace("%", ""));
  return Number.isFinite(n) ? n : null;
};

async function fetchNightLive(): Promise<NightSession> {
  const res = await fetchJson<{ RtData?: { QuoteList?: TaifexQuote[] } }>(
    "https://mis.taifex.com.tw/futures/api/getQuoteList",
    {
      method: "POST",
      timeoutMs: 10_000,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        MarketType: "1",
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
  const q = (res.RtData?.QuoteList ?? []).filter((x) => /^TXF[A-Z]\d-[A-Z]$/.test(x.SymbolID))[0];
  const last = num(q?.CLastPrice);
  const change = num(q?.CDiff);
  const pct = num(q?.CDiffRate);
  if (!q || last === null || change === null || pct === null) throw new Error("期交所沒有夜盤報價");
  // 夜盤的 CDate 是開盤那天；午夜之後成交的實際日期要加一天
  const d = q.CDate;
  const base = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)) - 8 * 3_600_000; // 台北 00:00
  const ms = base + (q.CTime < "150000" ? DAY : 0) + (+q.CTime.slice(0, 2) * 60 + +q.CTime.slice(2, 4)) * 60_000;
  const month = Number(q.DispCName.match(/(\d{2})\d$/)?.[1]);
  return {
    id: "txn",
    name: "台指期夜盤",
    contract: month ? `${month} 月合約` : "近月",
    last,
    change,
    changePct: pct,
    time: taipeiTime(ms),
    note: "相對日盤收盤",
    source: "即時",
  };
}

/** 期交所每日行情的「盤後」列（較舊：報表日期當天清晨結束的那一場夜盤） */
async function fetchNightDaily(): Promise<NightSession> {
  const rows = await fetchJson<Record<string, string>[]>("https://openapi.taifex.com.tw/v1/DailyMarketReportFut", {
    timeoutMs: 20_000,
  });
  const tx = rows
    .filter((r) => r.Contract === "TX" && r.TradingSession === "盤後" && /^\d{6}$/.test(r["ContractMonth(Week)"]?.trim() ?? ""))
    .sort((a, b) => b.Date.localeCompare(a.Date) || a["ContractMonth(Week)"].localeCompare(b["ContractMonth(Week)"]));
  const r = tx[0];
  const last = num(r?.Last);
  const change = num(r?.Change);
  const pct = num(r?.["%"]);
  if (!r || last === null || change === null || pct === null) throw new Error("期交所每日行情沒有夜盤資料");
  const d = r.Date;
  return {
    id: "txn",
    name: "台指期夜盤",
    contract: `${Number(r["ContractMonth(Week)"].trim().slice(4, 6))} 月合約`,
    last,
    change,
    changePct: pct,
    time: `${Number(d.slice(4, 6))}/${Number(d.slice(6, 8))} 05:00`,
    note: "期交所每日行情",
    source: "每日行情",
  };
}

/** 最新一場台指期夜盤（快取 2 分鐘；即時來源故障時沿用 3 天內最後一次成功的資料） */
export async function getNightSession(): Promise<NightSession | null> {
  try {
    return await cached("global:night:v1", 2 * MINUTE, fetchNightLive, { staleWhileRevalidate: 3 * DAY });
  } catch {
    try {
      return await cached("global:night-daily:v1", 30 * MINUTE, fetchNightDaily, { staleWhileRevalidate: DAY });
    } catch {
      return null;
    }
  }
}

// ───────────────────────── 綜合 ─────────────────────────

export type GlobalSnapshot = { us: GlobalQuote[]; night: NightSession | null };

export async function getGlobalSnapshot(): Promise<GlobalSnapshot> {
  const [us, night] = await Promise.all([getUsMarket().catch(() => [] as GlobalQuote[]), getNightSession()]);
  return { us, night };
}
