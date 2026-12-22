// 券商分點進出（主力進出）：資料來自富邦證券 e-Broker 的「主力進出」頁面（Big5 HTML），
// 每個區間列出買超、賣超前 15 名的券商分點，以及合計買賣超與平均成本。
//
// 證交所「買賣日報表」需要輸入驗證碼、FinMind 的分點資料需付費會員，所以改用這個公開頁面。
// 單位：張。資料在收盤後更新，快取 1 小時。

import { cached, HOUR } from "@/lib/twse/cache";
import { fetchText } from "@/lib/twse/http";
import { profileBranches, styleSignals, type BranchProfile, type StyleSignal } from "./brokerStyles";
import type { Tone } from "./types";

const BASE = "https://fubon-ebrokerdj.fbs.com.tw";

/** 富邦頁面的區間代號 */
export const BROKER_PERIODS = [
  { id: 1, days: 1, label: "近 1 日" },
  { id: 2, days: 5, label: "近 5 日" },
  { id: 4, days: 20, label: "近 20 日" },
  { id: 6, days: 60, label: "近 60 日" },
] as const;

export type BranchRow = {
  name: string; // 例如「凱基-台北」「美林」
  buy: number;
  sell: number;
  net: number; // 買超為正、賣超為負
  pct: number | null; // 佔成交比重（%）
  foreign: boolean; // 外資券商
  gov: boolean; // 官股券商（八大行庫體系）
  link: string | null; // 富邦分點明細頁
  /** 操作風格（隔日沖、當日沖、短線、長線）；只判斷近 1、5 日前 10 名，其餘沒有 */
  profile?: BranchProfile | null;
};

export type BrokerPeriod = {
  days: number;
  label: string;
  updated: string | null; // 最後更新日 YYYY-MM-DD
  buys: BranchRow[]; // 買超前 15 名
  sells: BranchRow[]; // 賣超前 15 名（net 為負）
  totalBuy: number | null; // 前 15 名合計買超張數
  totalSell: number | null;
  avgBuyCost: number | null; // 前 15 名平均買超成本
  avgSellCost: number | null;
  volume: number | null; // 區間成交量（由佔成交比重反推）
  concentrationPct: number | null; // 籌碼集中度 =（買超前15 − 賣超前15）÷ 成交量
  foreignNet: number; // 前 15 名中外資券商的買賣超合計
  govNet: number; // 前 15 名中官股券商的買賣超合計
};

export type BrokerInsight = { text: string; tone: Tone };

export type BrokerReport = {
  code: string;
  close: number | null;
  periods: BrokerPeriod[];
  insights: BrokerInsight[];
  /** 分點風格對籌碼面評分的影響 */
  signals: StyleSignal[];
};

// 外資券商（分點名稱沒有「-」的外商）；其餘視為本土券商
const FOREIGN_BROKER = /美林|摩根|高盛|瑞銀|花旗|野村|法銀|巴黎|麥格理|瑞士信貸|瑞信|德意志|[匯滙]豐|大和|里昂|美商|港商|新加坡商|英商|法商|星展|巴克萊|傑富瑞|渣打/;

// 官股券商：常被視為政府基金護盤或調節的指標
const GOV_BROKER = /^(臺銀|台銀|土銀|合庫|第一金|華南永昌|兆豐|彰銀|台灣企銀|臺灣企銀)/;

const num = (s: string): number | null => {
  const t = s.replace(/[,%\s]/g, "").replace(/&nbsp;/g, "");
  if (!t || t === "-") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const decode = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();

/** 解析富邦主力進出頁面（匯出以便測試） */
export function parseBrokerPage(html: string, days: number, label: string): BrokerPeriod {
  const updated = html.match(/最後更新日：\s*(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  const buys: BranchRow[] = [];
  const sells: BranchRow[] = [];

  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)];
    // 資料列：券商、買進、賣出、買(賣)超、佔成交比重 ×（買超側 + 賣超側）
    for (const start of [0, 5]) {
      const c = cells.slice(start, start + 5);
      if (c.length < 5 || !/t4t1/.test(c[0][1]) || !c.slice(1).every((x) => /t3n1/.test(x[1]))) continue;
      const name = decode(c[0][2]);
      if (!name || /合計|平均/.test(name)) continue;
      const buy = num(decode(c[1][2]));
      const sell = num(decode(c[2][2]));
      const diff = num(decode(c[3][2]));
      if (buy === null || sell === null || diff === null) continue;
      const href = c[0][2].match(/href="([^"]+)"/)?.[1];
      const row: BranchRow = {
        name,
        buy,
        sell,
        net: start === 0 ? Math.abs(diff) : -Math.abs(diff),
        pct: num(decode(c[4][2])),
        foreign: !name.includes("-") && FOREIGN_BROKER.test(name),
        gov: GOV_BROKER.test(name),
        link: href ? `${BASE}${href.replace(/&amp;/g, "&")}` : null,
      };
      (start === 0 ? buys : sells).push(row);
    }
  }

  const total = (label: string) => {
    const m = html.match(new RegExp(`${label}<\\/td>\\s*<td[^>]*>([^<]*)<`, "i"));
    return m ? num(m[1]) : null;
  };
  const totalBuy = total("合計買超張數");
  const totalSell = total("合計賣超張數");

  // 成交量：每一列「買賣超 ÷ 佔成交比重」都應相同，取中位數避免四捨五入誤差
  const estimates = [...buys, ...sells]
    .filter((r) => r.pct && Math.abs(r.net) >= 10)
    .map((r) => Math.abs(r.net) / (r.pct! / 100))
    .sort((a, b) => a - b);
  const volume = estimates.length ? Math.round(estimates[Math.floor(estimates.length / 2)]) : null;
  const sumBuy = totalBuy ?? buys.reduce((a, r) => a + r.net, 0);
  const sumSell = totalSell ?? -sells.reduce((a, r) => a + r.net, 0);
  const concentrationPct = volume ? Math.round(((sumBuy - sumSell) / volume) * 1000) / 10 : null;

  return {
    days,
    label,
    updated: updated ? `${updated[1]}-${updated[2].padStart(2, "0")}-${updated[3].padStart(2, "0")}` : null,
    buys,
    sells,
    totalBuy,
    totalSell,
    avgBuyCost: total("平均買超成本"),
    avgSellCost: total("平均賣超成本"),
    volume,
    concentrationPct,
    foreignNet: [...buys, ...sells].filter((r) => r.foreign).reduce((a, r) => a + r.net, 0),
    govNet: [...buys, ...sells].filter((r) => r.gov).reduce((a, r) => a + r.net, 0),
  };
}

function fetchPeriod(code: string, period: (typeof BROKER_PERIODS)[number]): Promise<BrokerPeriod> {
  return cached(`brokers:${code}:${period.id}`, HOUR, async () => {
    const path = period.id === 1 ? `/z/zc/zco/zco_${code}.djhtm` : `/z/zc/zco/zco_${code}_${period.id}.djhtm`;
    const html = await fetchText(`${BASE}${path}`, { timeoutMs: 20_000, encoding: "big5" });
    return parseBrokerPage(html, period.days, period.label);
  });
}

/**
 * 籌碼集中度分級（籌碼面評分與文字說明共用）。
 * 區間越短越容易受單日大單影響，所以 5 日門檻較高：5 日 ±10%、20 日以上 ±3%（強烈：±8%）。
 * 回傳 2 / 1 = 明顯 / 略為集中（吃貨），-1 / -2 = 略為 / 明顯分散（出貨），0 = 沒有方向。
 */
export function concentrationLevel(days: number, pct: number): -2 | -1 | 0 | 1 | 2 {
  const [weak, strong] = days <= 5 ? [10, 20] : [3, 8];
  if (pct >= strong) return 2;
  if (pct >= weak) return 1;
  if (pct <= -strong) return -2;
  if (pct <= -weak) return -1;
  return 0;
}

const fmt = (n: number, d = 0) => n.toLocaleString("zh-TW", { maximumFractionDigits: d });
const signed = (n: number) => `${n > 0 ? "+" : ""}${fmt(n)}`;

/** 依各區間資料整理重點（匯出以便測試） */
export function brokerInsights(periods: BrokerPeriod[], close: number | null): BrokerInsight[] {
  const out: BrokerInsight[] = [];
  const by = (days: number) => periods.find((p) => p.days === days && (p.buys.length || p.sells.length));
  const d1 = by(1);
  const d5 = by(5);
  const d20 = by(20);

  // 籌碼集中度：近 5 日、20 日
  for (const p of [d5, d20]) {
    if (!p || p.concentrationPct === null) continue;
    const c = p.concentrationPct;
    const level = concentrationLevel(p.days, c);
    out.push(
      level > 0
        ? { tone: "good", text: `${p.label}籌碼集中度 ${fmt(c, 1)}%，買超集中在少數分點，主力偏向吃貨` }
        : level < 0
          ? { tone: "bad", text: `${p.label}籌碼集中度 ${fmt(c, 1)}%，賣超集中在少數分點，主力偏向出貨` }
          : { tone: "neutral", text: `${p.label}籌碼集中度 ${fmt(c, 1)}%，買賣力道分散，沒有明顯主力方向` },
    );
  }

  // 主力平均成本 vs 現價
  const costRef = d20 ?? d5;
  if (costRef?.avgBuyCost && close) {
    const diff = ((close - costRef.avgBuyCost) / costRef.avgBuyCost) * 100;
    out.push({
      tone: diff >= 0 ? "good" : "bad",
      text:
        diff >= 0
          ? `${costRef.label}主力（買超前 15 名）平均成本約 ${fmt(costRef.avgBuyCost, 2)} 元，現價高出 ${fmt(diff, 1)}%，主力目前獲利`
          : `${costRef.label}主力（買超前 15 名）平均成本約 ${fmt(costRef.avgBuyCost, 2)} 元，現價低 ${fmt(-diff, 1)}%，主力套牢，反彈時可能有解套賣壓`,
    });
  }

  // 外資券商分點
  const fp = d5 ?? d1;
  if (fp && fp.foreignNet !== 0) {
    out.push({
      tone: fp.foreignNet > 0 ? "good" : "bad",
      text: `${fp.label}外資券商分點（前 15 名內）合計${fp.foreignNet > 0 ? "買超" : "賣超"} ${fmt(Math.abs(fp.foreignNet))} 張`,
    });
  }

  // 官股券商：只在明顯（佔成交量 1% 以上）時提出
  const gp = d20 ?? d5;
  if (gp?.volume && Math.abs(gp.govNet) / gp.volume >= 0.01) {
    out.push({
      tone: gp.govNet > 0 ? "good" : "bad",
      text: `${gp.label}官股券商（臺銀、土銀、合庫等）合計${gp.govNet > 0 ? "買超" : "賣超"} ${fmt(Math.abs(gp.govNet))} 張，佔成交量 ${fmt((Math.abs(gp.govNet) / gp.volume) * 100, 1)}%${gp.govNet > 0 ? "，可能有政府基金進場" : ""}`,
    });
  }

  // 連續出現在買超（賣超）名單的分點：近 1、5、20 日都在榜上
  if (d1 && d5 && d20) {
    const names = (p: BrokerPeriod, side: "buys" | "sells") => new Set(p[side].map((r) => r.name));
    for (const side of ["buys", "sells"] as const) {
      const s5 = names(d5, side);
      const s20 = names(d20, side);
      const steady = d1[side].filter((r) => s5.has(r.name) && s20.has(r.name)).slice(0, 3);
      if (steady.length) {
        out.push({
          tone: side === "buys" ? "good" : "bad",
          text: `持續${side === "buys" ? "買超" : "賣超"}的分點（近 1、5、20 日都在前 15 名）：${steady.map((r) => r.name).join("、")}`,
        });
      }
    }
  }

  // 最新一日最大買超分點
  const top = d1?.buys[0];
  if (top && d1?.volume) {
    out.push({
      tone: "neutral",
      text: `${d1.updated ?? "最新一日"} 買超第一名為 ${top.name}（${signed(top.net)} 張，佔成交量 ${fmt(top.pct ?? 0, 2)}%）`,
    });
  }
  return out;
}

/** 券商分點進出：近 1、5、20、60 日；個別區間失敗時略過 */
export async function getBrokerReport(code: string, close: number | null): Promise<BrokerReport> {
  const results = await Promise.allSettled(BROKER_PERIODS.map((p) => fetchPeriod(code, p)));
  const periods = results
    .filter((r): r is PromiseFulfilledResult<BrokerPeriod> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((p) => p.buys.length || p.sells.length);
  if (!periods.length) {
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw (failed as PromiseRejectedResult).reason;
  }
  // 分點風格：取不到時照樣回傳分點資料
  const profiles = await profileBranches(code, periods).catch((error) => {
    console.warn("[brokers] 分點風格判斷失敗：", error instanceof Error ? error.message : error);
    return new Map<string, BranchProfile>();
  });
  // 複製一份再加上風格（快取中的物件不要直接修改）
  const withProfile = (r: BranchRow): BranchRow => ({ ...r, profile: profiles.get(r.name) ?? null });
  const enriched = periods.map((p) => ({ ...p, buys: p.buys.map(withProfile), sells: p.sells.map(withProfile) }));
  const signals = styleSignals(enriched);
  return {
    code,
    close,
    periods: enriched,
    insights: [...brokerInsights(enriched, close), ...signals.map(({ text, tone }) => ({ text, tone }))],
    signals,
  };
}
