// 族群（產業）觀察建議：綜合近一週的技術面、籌碼面、基本面與新聞面，挑出三個值得觀察的族群。
//
// 資料（上市＋上櫃普通股，全部來自公開資料，不消耗 FinMind 額度）：
//   技術面：最近 11 個交易日的收盤價與成交金額 → 近 5 日漲幅、上漲家數比例、站上 10 日均價比例、資金流入
//   籌碼面：最近 5 個交易日三大法人買賣超 → 法人買超金額占成交值比例、投信買超、法人買超家數比例
//   基本面：最新月營收年增率、累計營收年增率、本益比、殖利率
//   新聞面：Google 新聞近 7 天族群新聞數量與標題多空
//
// 各項指標先在所有族群間換算成百分位（0~100），再依三種觀點加權：
//   1. 強勢動能：技術面＋籌碼面都強，趨勢已經成形
//   2. 法人進駐、漲幅尚小：法人買超但股價還沒大漲，提早布局
//   3. 營收成長、評價合理：營收成長且本益比不高，偏中長線
// 每種觀點選出一個族群（三個族群不重複）。

import { getStockNews, getTopicNews, headlineTone, type NewsItem, type TopicNews } from "@/lib/news/rss";
import { cached, DAY, MINUTE } from "@/lib/twse/cache";
import { getMarketDay, getRecentTradingDates } from "@/lib/twse/daily";
import { median } from "./indicators";
import { getScreenerData, type ScreenerRow } from "./screener";

export type PickKind = "momentum" | "accumulation" | "growth";

export type SectorStats = {
  industry: string;
  members: number; // 納入計算的股票數
  ret5: number; // 近 5 日漲幅中位數（%）
  prevRet5: number | null; // 前一週漲幅中位數（%）
  upShare: number; // 近 5 日上漲家數比例（%）
  above10Share: number; // 收盤站上 10 日均價的比例（%）
  flowPct: number | null; // 成交值占全市場比重，本週相對上週的變化（%）
  valueYi: number; // 近 5 日成交值（億）
  instNetYi: number; // 近 5 日三大法人買賣超（億，以收盤價估算）
  foreignNetYi: number;
  trustNetYi: number;
  instRatio: number; // 法人買賣超 ÷ 成交值（%）
  instBuyShare: number; // 法人買超家數比例（%）
  revYoy: number | null; // 月營收年增率中位數（%）
  revGrowthShare: number | null; // 月營收年增 > 0 的比例（%）
  cumRevYoy: number | null;
  pe: number | null; // 本益比中位數（只計正值）
  yield: number | null; // 殖利率中位數（%）
  scores: { tech: number; chips: number; fund: number; value: number; news: number | null };
};

export type PickStock = {
  code: string;
  name: string;
  market: string;
  close: number;
  ret5: number;
  instNetYi: number;
  revYoy: number | null;
  pe: number | null;
  score: number; // 推薦分數（族群內相對排名，0~100）
  reasons: { dimension: "技術面" | "籌碼面" | "基本面" | "新聞面"; text: string }[];
  risks: string[];
  avg10: number; // 10 日均價
  low10: number; // 近 10 日最低收盤
  high10: number; // 近 10 日最高收盤
  watchPrice: string; // 觀察買點說明
  news: { count: number; positive: number; negative: number; top: NewsItem | null } | null;
};

export type SectorPick = {
  kind: PickKind;
  title: string;
  tagline: string;
  score: number;
  stats: SectorStats;
  reasons: { dimension: "技術面" | "籌碼面" | "基本面" | "新聞面"; text: string }[];
  cautions: string[];
  stocks: PickStock[];
  news: (Omit<TopicNews, "headlines"> & { headlines: NewsItem[] }) | null;
};

export type SectorReport = {
  generatedAt: string;
  from: string; // 近一週起始日（第 1 個交易日）
  to: string; // 最新交易日
  market: { ret5: number; upShare: number; instNetYi: number };
  picks: SectorPick[];
  ranking: SectorStats[]; // 全部族群（依綜合分數排序）
};

const EXCLUDED = new Set(["ETF", "其他", "其他業", "綜合", "存託憑證"]);
const MIN_MEMBERS = 5;

// Google 新聞搜尋用的關鍵字（產業別名稱不是新聞常用說法）
const NEWS_QUERY: Record<string, string> = {
  半導體業: "半導體 股",
  電子零組件業: "(被動元件 OR PCB OR 電子零組件) 股",
  電腦及週邊設備業: "(伺服器 OR 電腦週邊) 概念股",
  光電業: "(光電 OR 面板) 股",
  通信網路業: "(網通 OR 光通訊) 股",
  電子通路業: "電子通路 股",
  資訊服務業: "資訊服務 股",
  其他電子業: "電子股",
  生技醫療業: "生技股",
  金融保險業: "金融股",
  航運業: "航運股",
  鋼鐵工業: "鋼鐵股",
  建材營造業: "營建股",
  塑膠工業: "塑化股",
  化學工業: "化工股",
  紡織纖維: "紡織股",
  電機機械: "(機械 OR 重電) 股",
  電器電纜: "(電線電纜 OR 重電) 股",
  汽車工業: "汽車 股",
  食品工業: "食品股",
  觀光餐旅: "觀光股",
  貿易百貨業: "百貨 股",
  油電燃氣業: "油電燃氣 股",
  水泥工業: "水泥股",
  玻璃陶瓷: "玻璃陶瓷 股",
  造紙工業: "造紙股",
  橡膠工業: "橡膠股",
  綠能環保: "綠能 概念股",
  數位雲端: "雲端 概念股",
  運動休閒: "運動休閒 股",
  居家生活: "居家 股",
  文化創意業: "文創 股",
  農業科技業: "農業科技 股",
  電子商務: "電商 股",
};
const newsQuery = (industry: string) => NEWS_QUERY[industry] ?? `${industry.replace(/業$/, "")} 股`;

const KIND_META: Record<PickKind, { title: string; tagline: string }> = {
  momentum: { title: "強勢動能", tagline: "股價與法人同步轉強，趨勢已成形，適合順勢觀察拉回買點" },
  accumulation: { title: "法人進駐、漲幅尚小", tagline: "法人持續買超但股價還沒大漲，可提早觀察布局" },
  growth: { title: "營收成長、評價合理", tagline: "營收成長動能佳且本益比不高，適合中長線觀察" },
};

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);
const signed = (n: number, d = 1, unit = "%") => `${n > 0 ? "+" : ""}${round(n, d)}${unit}`;
const yi = (n: number) => `${n > 0 ? "+" : ""}${round(n, 1)} 億`;

/** 百分位排名：值越大分數越高（0~100）；缺值給 50 */
function rankScores<T>(items: T[], value: (t: T) => number | null): Map<T, number> {
  const valid = items.filter((t) => value(t) !== null).sort((a, b) => value(a)! - value(b)!);
  const map = new Map<T, number>();
  const n = valid.length;
  // 同值取相同排名（平均名次）
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && value(valid[j + 1]) === value(valid[i])) j++;
    const score = n > 1 ? ((i + j) / 2 / (n - 1)) * 100 : 50;
    for (let k = i; k <= j; k++) map.set(valid[k], score);
    i = j + 1;
  }
  for (const t of items) if (!map.has(t)) map.set(t, 50);
  return map;
}

const weighted = (parts: [number, number][]) =>
  parts.reduce((s, [v, w]) => s + v * w, 0) / parts.reduce((s, [, w]) => s + w, 0);

type StockWeek = {
  row: ScreenerRow;
  close: number;
  ret5: number;
  prevRet5: number | null;
  above10: boolean;
  value5: number; // 元
  valuePrev5: number;
  instNet: number; // 元
  foreignNet: number;
  trustNet: number;
  avg10: number;
  low10: number;
  high10: number;
  instBuyDays: number; // 近 5 日法人買超天數
  instDays: number; // 有法人資料的天數
  foreignStreak: number; // 外資連續買超天數（到最新交易日）
  trustStreak: number; // 投信連續買超天數
};

async function loadWeek() {
  const dates = await getRecentTradingDates(12);
  const days = (await Promise.all(dates.map((d) => getMarketDay(d, false)))).filter((d) => d !== null);
  if (days.length < 6) throw new Error("近期交易日資料不足，無法計算族群表現");
  const used = days.slice(-11);
  const instDays = await Promise.all(used.slice(-5).map((d) => getMarketDay(d.date, true)));
  return { days: used, instDays: instDays.filter((d) => d !== null) };
}

function buildStocks(rows: ScreenerRow[], week: Awaited<ReturnType<typeof loadWeek>>): StockWeek[] {
  const { days, instDays } = week;
  const last = days.length - 1;
  const out: StockWeek[] = [];
  for (const row of rows) {
    if (!row.isStock || EXCLUDED.has(row.industry)) continue;
    const bars = days.map((d) => d.bars[row.code]);
    const c0 = bars[last]?.close;
    const c5 = bars[last - 5]?.close;
    if (!c0 || !c5) continue;
    const c10 = last >= 10 ? bars[last - 10]?.close : undefined;
    const recent = bars.slice(-10).filter((b) => b !== undefined);
    const avg10 = recent.reduce((s, b) => s + b.close, 0) / recent.length;
    let instNet = 0, foreignNet = 0, trustNet = 0, instBuyDays = 0, instCount = 0;
    const foreignDaily: number[] = [];
    const trustDaily: number[] = [];
    for (const d of instDays) {
      const inst = d.inst?.[row.code];
      const close = d.bars[row.code]?.close;
      foreignDaily.push(inst?.foreign ?? 0);
      trustDaily.push(inst?.trust ?? 0);
      if (!inst || !close) continue;
      instCount++;
      if (inst.total > 0) instBuyDays++;
      instNet += inst.total * close;
      foreignNet += inst.foreign * close;
      trustNet += inst.trust * close;
    }
    const streak = (daily: number[]) => {
      let n = 0;
      for (let i = daily.length - 1; i >= 0 && daily[i] > 0; i--) n++;
      return n;
    };
    const closes10 = recent.map((b) => b.close);
    out.push({
      row,
      close: c0,
      ret5: (c0 / c5 - 1) * 100,
      prevRet5: c10 ? (c5 / c10 - 1) * 100 : null,
      above10: c0 > avg10,
      value5: bars.slice(-5).reduce((s, b) => s + (b?.value ?? 0), 0),
      valuePrev5: bars.slice(-10, -5).reduce((s, b) => s + (b?.value ?? 0), 0),
      instNet,
      foreignNet,
      trustNet,
      avg10,
      low10: Math.min(...closes10),
      high10: Math.max(...closes10),
      instBuyDays,
      instDays: instCount,
      foreignStreak: streak(foreignDaily),
      trustStreak: streak(trustDaily),
    });
  }
  return out;
}

function sectorStats(stocks: StockWeek[]): { stats: SectorStats[]; groups: Map<string, StockWeek[]> } {
  const groups = new Map<string, StockWeek[]>();
  for (const s of stocks) groups.set(s.row.industry, [...(groups.get(s.row.industry) ?? []), s]);
  const totalValue = stocks.reduce((s, x) => s + x.value5, 0);
  const totalPrev = stocks.reduce((s, x) => s + x.valuePrev5, 0);

  const stats: SectorStats[] = [];
  for (const [industry, list] of groups) {
    if (list.length < MIN_MEMBERS) continue;
    const value5 = list.reduce((s, x) => s + x.value5, 0);
    const prev5 = list.reduce((s, x) => s + x.valuePrev5, 0);
    const instNet = list.reduce((s, x) => s + x.instNet, 0);
    const revs = list.map((x) => x.row.revYoy).filter((v) => v !== null);
    const cums = list.map((x) => x.row.cumRevYoy).filter((v) => v !== null);
    const pes = list.map((x) => x.row.pe).filter((v) => v !== null && v > 0) as number[];
    const yields = list.map((x) => x.row.yield).filter((v) => v !== null);
    const prevRets = list.map((x) => x.prevRet5).filter((v) => v !== null);
    stats.push({
      industry,
      members: list.length,
      ret5: round(median(list.map((x) => x.ret5))!, 2),
      prevRet5: prevRets.length ? round(median(prevRets)!, 2) : null,
      upShare: round(pct(list.filter((x) => x.ret5 > 0).length, list.length)),
      above10Share: round(pct(list.filter((x) => x.above10).length, list.length)),
      flowPct:
        prev5 > 0 && totalPrev > 0 ? round(((value5 / totalValue) / (prev5 / totalPrev) - 1) * 100) : null,
      valueYi: round(value5 / 1e8, 0),
      instNetYi: round(instNet / 1e8),
      foreignNetYi: round(list.reduce((s, x) => s + x.foreignNet, 0) / 1e8),
      trustNetYi: round(list.reduce((s, x) => s + x.trustNet, 0) / 1e8),
      instRatio: round(pct(instNet, value5), 2),
      instBuyShare: round(pct(list.filter((x) => x.instNet > 0).length, list.length)),
      revYoy: revs.length >= 3 ? round(median(revs)!) : null,
      revGrowthShare: revs.length >= 3 ? round(pct(revs.filter((v) => v > 0).length, revs.length)) : null,
      cumRevYoy: cums.length >= 3 ? round(median(cums)!) : null,
      pe: pes.length >= 3 ? round(median(pes)!) : null,
      yield: yields.length >= 3 ? round(median(yields)!, 2) : null,
      scores: { tech: 50, chips: 50, fund: 50, value: 50, news: null },
    });
  }

  // 各指標換算為族群間的百分位
  const r = (fn: (s: SectorStats) => number | null) => rankScores(stats, fn);
  const ret = r((s) => s.ret5), up = r((s) => s.upShare), above = r((s) => s.above10Share), flow = r((s) => s.flowPct);
  const inst = r((s) => s.instRatio), trust = r((s) => pct(s.trustNetYi, s.valueYi)), buy = r((s) => s.instBuyShare);
  const rev = r((s) => s.revYoy), grow = r((s) => s.revGrowthShare), cum = r((s) => s.cumRevYoy);
  const cheap = r((s) => (s.pe === null ? null : -s.pe)), yld = r((s) => s.yield);
  for (const s of stats) {
    s.scores = {
      tech: Math.round(weighted([[ret.get(s)!, 2], [up.get(s)!, 1], [above.get(s)!, 1], [flow.get(s)!, 1]])),
      chips: Math.round(weighted([[inst.get(s)!, 2], [trust.get(s)!, 1], [buy.get(s)!, 1]])),
      fund: Math.round(weighted([[rev.get(s)!, 2], [grow.get(s)!, 1], [cum.get(s)!, 1]])),
      value: Math.round(weighted([[cheap.get(s)!, 2], [yld.get(s)!, 1]])),
      news: null,
    };
  }
  return { stats, groups };
}

/** 各觀點的基本分數（新聞面另外加入）與門檻 */
const KIND_RULES: Record<PickKind, { base: (s: SectorStats) => number; eligible: (s: SectorStats, m: SectorReport["market"]) => boolean }> = {
  momentum: {
    base: (s) => weighted([[s.scores.tech, 0.45], [s.scores.chips, 0.35], [s.scores.fund, 0.2]]),
    eligible: (s, m) => s.ret5 > Math.max(0, m.ret5) && s.upShare >= 50 && s.instNetYi > 0,
  },
  accumulation: {
    base: (s) => weighted([[s.scores.chips, 0.55], [s.scores.fund, 0.25], [100 - s.scores.tech, 0.2]]),
    eligible: (s, m) => s.instNetYi > 0 && s.instRatio > 0 && s.ret5 <= m.ret5 + 3,
  },
  growth: {
    base: (s) => weighted([[s.scores.fund, 0.55], [s.scores.value, 0.25], [s.scores.chips, 0.2]]),
    eligible: (s) => (s.revYoy ?? 0) > 0 && (s.revGrowthShare ?? 0) >= 50,
  },
};

function newsScore(n: TopicNews): number {
  // 標題多空淨比例為主，新聞量為輔
  const tone = n.count > 0 ? (n.positive - n.negative) / Math.max(n.count, 5) : 0;
  const volume = Math.min(n.count / 60, 1) * 100;
  return Math.round(Math.max(0, Math.min(100, 50 + tone * 150)) * 0.75 + volume * 0.25);
}

/** 個股評分：依觀點不同，著重的指標不同（族群內相對排名） */
function scoreStocks(kind: PickKind, list: StockWeek[]) {
  // 流動性：近 5 日平均成交值至少 5,000 萬
  const liquid = list.filter((x) => x.value5 / 5 >= 5e7);
  const pool = liquid.length >= 3 ? liquid : list;
  const ret = rankScores(pool, (x) => x.ret5);
  const inst = rankScores(pool, (x) => (x.value5 > 0 ? x.instNet / x.value5 : 0));
  const rev = rankScores(pool, (x) => x.row.revYoy);
  const score = (x: StockWeek) => {
    switch (kind) {
      case "momentum":
        // 趨勢向上（站上 10 日均價）、法人買超
        return x.above10 && x.instNet > 0 ? ret.get(x)! * 0.5 + inst.get(x)! * 0.35 + rev.get(x)! * 0.15 : -1;
      case "accumulation":
        // 法人買超、近一週漲幅不超過 5%
        return x.instNet > 0 && x.ret5 <= 5 ? inst.get(x)! * 0.65 + (100 - ret.get(x)!) * 0.15 + rev.get(x)! * 0.2 : -1;
      case "growth":
        // 營收年增、本益比 25 倍以下
        return (x.row.revYoy ?? 0) > 0 && x.row.pe !== null && x.row.pe <= 25
          ? rev.get(x)! * 0.6 + inst.get(x)! * 0.2 + (100 - ret.get(x)!) * 0.2
          : -1;
    }
  };
  return pool
    .map((x) => ({ x, score: score(x) }))
    .filter((s) => s.score >= 0)
    .sort((a, b) => b.score - a.score);
}

const fmtP = (n: number) => (n >= 100 ? round(n, 0) : round(n, n >= 10 ? 1 : 2)).toLocaleString("zh-TW");

/** 產生個股推薦原因與風險 */
function explainStock(
  kind: PickKind,
  x: StockWeek,
  s: SectorStats,
  news: PickStock["news"],
): Pick<PickStock, "reasons" | "risks" | "watchPrice"> {
  const reasons: PickStock["reasons"] = [];
  const risks: string[] = [];
  const r = x.row;
  const valueYi = x.value5 / 1e8;

  // 技術面
  const tech: string[] = [];
  tech.push(`近 5 日 ${signed(x.ret5)}${x.ret5 > s.ret5 ? `，強於族群中位數 ${signed(s.ret5)}` : `，族群中位數 ${signed(s.ret5)}`}`);
  tech.push(x.above10 ? `站上 10 日均價 ${fmtP(x.avg10)}` : `位於 10 日均價 ${fmtP(x.avg10)} 之下`);
  if (x.valuePrev5 > 0 && x.value5 / x.valuePrev5 >= 1.5) tech.push(`成交值較上週放大 ${round(x.value5 / x.valuePrev5, 1)} 倍`);
  reasons.push({ dimension: "技術面", text: tech.join("，") });

  // 籌碼面
  const chips: string[] = [];
  chips.push(`法人近 5 日${x.instNet >= 0 ? "買超" : "賣超"} ${fmtP(Math.abs(x.instNet / 1e8))} 億（${x.instDays} 天中 ${x.instBuyDays} 天買超，占成交值 ${signed(pct(x.instNet, x.value5))}）`);
  if (x.foreignStreak >= 2) chips.push(`外資連 ${x.foreignStreak} 日買超`);
  if (x.trustStreak >= 2) chips.push(`投信連 ${x.trustStreak} 日買超`);
  else if (x.trustNet > 0 && Math.abs(x.trustNet) >= Math.abs(x.foreignNet)) chips.push(`主要買盤為投信 ${yi(x.trustNet / 1e8)}`);
  reasons.push({ dimension: "籌碼面", text: chips.join("，") });

  // 基本面
  const fund: string[] = [];
  if (r.revYoy !== null) fund.push(`月營收年增 ${signed(r.revYoy, 0)}${r.cumRevYoy !== null ? `、累計 ${signed(r.cumRevYoy, 0)}` : ""}`);
  if (r.pe !== null) fund.push(`本益比 ${round(r.pe, 1)} 倍${s.pe !== null ? (r.pe < s.pe ? `，低於族群中位數 ${s.pe}` : `，族群中位數 ${s.pe}`) : ""}`);
  else fund.push("近四季虧損或無本益比");
  if ((r.yield ?? 0) >= 4) fund.push(`殖利率 ${r.yield}%`);
  reasons.push({ dimension: "基本面", text: fund.join("，") });

  // 新聞面
  if (news && news.count > 0) {
    reasons.push({
      dimension: "新聞面",
      text: `近 7 天個股新聞 ${news.count} 則（偏多 ${news.positive}、偏空 ${news.negative}）${news.top ? `，例如「${news.top.title}」` : ""}`,
    });
  } else if (news) {
    reasons.push({ dimension: "新聞面", text: "近 7 天沒有個股新聞，題材面較冷" });
  }

  // 風險
  if (x.ret5 >= 15) risks.push(`一週已漲 ${round(x.ret5, 0)}%，短線乖離大，追高風險高`);
  else if (x.ret5 >= 8) risks.push("短線漲幅較大，宜等拉回");
  if (x.instNet < 0) risks.push("法人近一週賣超");
  if (x.foreignNet < 0 && x.trustNet > 0 && x.foreignNet / 1e8 < -1) risks.push(`外資賣超 ${fmtP(Math.abs(x.foreignNet / 1e8))} 億`);
  if (r.pe !== null && r.pe >= 40) risks.push(`本益比 ${round(r.pe, 0)} 倍偏高`);
  if (r.pe === null) risks.push("目前沒有獲利（無本益比）");
  if ((r.revYoy ?? 0) < 0) risks.push("月營收年減");
  if (news && news.negative > news.positive) risks.push("近期新聞偏空");
  if (valueYi / 5 < 1) risks.push("成交量較小，進出留意流動性");

  // 觀察買點（參考，完整估價請看個股頁）
  const watchPrice =
    kind === "momentum"
      ? `拉回 10 日均價 ${fmtP(x.avg10)} 附近不破可觀察`
      : kind === "accumulation"
        ? `近 10 日區間 ${fmtP(x.low10)}–${fmtP(x.high10)}，靠近區間下緣可分批觀察`
        : `10 日均價 ${fmtP(x.avg10)}，可搭配個股頁的估價區間分批布局`;
  return { reasons, risks, watchPrice };
}

/** 從族群中推薦 3 檔個股，附上推薦原因（含個股新聞） */
async function recommendStocks(kind: PickKind, list: StockWeek[], s: SectorStats): Promise<PickStock[]> {
  const ranked = scoreStocks(kind, list).slice(0, 3);
  return Promise.all(
    ranked.map(async ({ x, score }) => {
      let news: PickStock["news"] = null;
      try {
        const name = x.row.name.replace(/-KY$|-DR$|\*$/i, "").trim();
        const weekAgo = Date.now() - 7 * 86_400_000;
        const items = (await getStockNews(x.row.code, name)).items.filter(
          (n) => n.publishedAt && Date.parse(n.publishedAt) >= weekAgo,
        );
        const tones = items.map((n) => headlineTone(n.title));
        news = {
          count: items.length,
          positive: tones.filter((t) => t > 0).length,
          negative: tones.filter((t) => t < 0).length,
          // 優先顯示偏多的新聞標題，沒有就用最新一則
          top: items[tones.indexOf(1)] ?? items[0] ?? null,
        };
      } catch {
        // 新聞抓不到不影響推薦
      }
      return {
        code: x.row.code,
        name: x.row.name,
        market: x.row.market,
        close: x.close,
        ret5: round(x.ret5, 2),
        instNetYi: round(x.instNet / 1e8, 2),
        revYoy: x.row.revYoy,
        pe: x.row.pe,
        score: Math.round(score),
        avg10: round(x.avg10, 2),
        low10: x.low10,
        high10: x.high10,
        news,
        ...explainStock(kind, x, s, news),
      };
    }),
  );
}
function explain(kind: PickKind, s: SectorStats, m: SectorReport["market"], news: TopicNews | null) {
  const reasons: SectorPick["reasons"] = [
    {
      dimension: "技術面",
      text: `近 5 日漲幅中位數 ${signed(s.ret5)}（大盤個股中位數 ${signed(m.ret5)}），${round(s.upShare, 0)}% 個股上漲、${round(s.above10Share, 0)}% 站上 10 日均價${
        s.flowPct !== null ? `；成交值占比較上週${s.flowPct >= 0 ? "增加" : "減少"} ${Math.abs(round(s.flowPct, 0))}%` : ""
      }`,
    },
    {
      dimension: "籌碼面",
      text: `三大法人近 5 日${s.instNetYi >= 0 ? "買超" : "賣超"} ${Math.abs(s.instNetYi)} 億（占成交值 ${signed(s.instRatio, 2)}），外資 ${yi(s.foreignNetYi)}、投信 ${yi(s.trustNetYi)}；${round(s.instBuyShare, 0)}% 個股獲法人買超`,
    },
    {
      dimension: "基本面",
      text:
        s.revYoy !== null
          ? `月營收年增中位數 ${signed(s.revYoy)}、${round(s.revGrowthShare ?? 0, 0)}% 公司營收成長，累計年增 ${s.cumRevYoy !== null ? signed(s.cumRevYoy) : "—"}；本益比中位數 ${s.pe ?? "—"} 倍、殖利率 ${s.yield ?? "—"}%`
          : "月營收資料不足",
    },
  ];
  if (news) {
    reasons.push({
      dimension: "新聞面",
      text: `近 7 天相關新聞 ${news.count} 則，標題偏多 ${news.positive} 則、偏空 ${news.negative} 則`,
    });
  }

  const cautions: string[] = [];
  if (s.ret5 >= 8) cautions.push(`近一週已上漲 ${round(s.ret5)}%，留意追高風險，等拉回再觀察`);
  if (s.prevRet5 !== null && s.prevRet5 >= 8 && s.ret5 >= 5) cautions.push("已連續兩週大漲，短線過熱機率較高");
  if (s.instNetYi > 0 && s.trustNetYi < 0 && s.foreignNetYi > 0) cautions.push("投信賣超，買盤主要來自外資");
  if (s.instNetYi > 0 && s.foreignNetYi < 0 && s.trustNetYi > 0) cautions.push(`外資賣超 ${Math.abs(s.foreignNetYi)} 億，買盤主要來自投信`);
  if ((s.pe ?? 0) >= 35) cautions.push(`本益比中位數 ${s.pe} 倍偏高，評價面支撐較弱`);
  if (news && news.negative > news.positive) cautions.push("近期新聞標題偏空，留意消息面變化");
  if ((s.revYoy ?? 0) < 0) cautions.push("月營收年減，基本面尚未跟上");
  if (s.instNetYi < 0) cautions.push("法人近一週賣超");
  return { reasons, cautions };
}

export function getSectorReport(): Promise<SectorReport> {
  return cached("sectors:report:v3", 30 * MINUTE, async () => {
    const [screener, week] = await Promise.all([getScreenerData(), loadWeek()]);
    const stocks = buildStocks(screener.rows, week);
    const { stats, groups } = sectorStats(stocks);
    if (stats.length < 3) throw new Error("族群資料不足");

    const market = {
      ret5: round(median(stocks.map((x) => x.ret5))!, 2),
      upShare: round(pct(stocks.filter((x) => x.ret5 > 0).length, stocks.length)),
      instNetYi: round(stocks.reduce((s, x) => s + x.instNet, 0) / 1e8),
    };

    // 每種觀點先取前 4 名候選，再查新聞面
    const kinds: PickKind[] = ["momentum", "accumulation", "growth"];
    const candidates = new Map<PickKind, SectorStats[]>();
    for (const kind of kinds) {
      const rule = KIND_RULES[kind];
      const eligible = stats.filter((s) => rule.eligible(s, market));
      const pool = eligible.length > 0 ? eligible : stats;
      candidates.set(kind, [...pool].sort((a, b) => rule.base(b) - rule.base(a)).slice(0, 4));
    }
    const newsMap = new Map<string, TopicNews | null>();
    for (const s of new Set([...candidates.values()].flat())) {
      try {
        const n = await getTopicNews(s.industry, newsQuery(s.industry));
        newsMap.set(s.industry, n);
        s.scores.news = newsScore(n);
      } catch {
        newsMap.set(s.industry, null);
      }
    }

    const picked = new Set<string>();
    const picks: SectorPick[] = [];
    for (const kind of kinds) {
      const rule = KIND_RULES[kind];
      const final = (s: SectorStats) => rule.base(s) * 0.85 + (s.scores.news ?? 50) * 0.15;
      const best = candidates
        .get(kind)!
        .filter((s) => !picked.has(s.industry))
        .sort((a, b) => final(b) - final(a))[0]
        ?? [...stats].filter((s) => !picked.has(s.industry)).sort((a, b) => rule.base(b) - rule.base(a))[0];
      if (!best) continue;
      picked.add(best.industry);
      const news = newsMap.get(best.industry) ?? null;
      const { reasons, cautions } = explain(kind, best, market, news);
      picks.push({
        kind,
        ...KIND_META[kind],
        score: Math.round(final(best)),
        stats: best,
        reasons,
        cautions,
        stocks: await recommendStocks(kind, groups.get(best.industry)!, best),
        news,
      });
    }

    const overall = (s: SectorStats) => (s.scores.tech + s.scores.chips + s.scores.fund) / 3;
    return {
      generatedAt: new Date().toISOString(),
      from: week.days.at(-5)!.date,
      to: week.days.at(-1)!.date,
      market,
      picks,
      ranking: [...stats].sort((a, b) => overall(b) - overall(a)),
    };
  }, { staleWhileRevalidate: DAY });
}
