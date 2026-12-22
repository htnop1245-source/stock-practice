// 個股綜合建議：把技術面（趨勢）、基本面、籌碼面、評價，以及最新的國際盤與台指期夜盤合成一個結論，
// 讓使用者一進個股頁就看到「現在是什麼趨勢、該怎麼做」。

import { getAdr, getGlobalSnapshot, type AdrQuote, type GlobalQuote, type GlobalSnapshot, type NightSession } from "@/lib/market/global";
import { getForeignReport, type ForeignReport } from "./foreign";
import { getChipReport, getEntryReport, getFundamentalReport, getOverview, getTechnicalReport } from "./report";
import type { EntryReport, Reason, Score, TechnicalReport, Tone } from "./types";

export type TrendLabel = "多頭趨勢" | "多頭回檔" | "盤整" | "空頭反彈" | "空頭趨勢";

export type Dimension = {
  key: "technical" | "fundamental" | "chips" | "valuation" | "global" | "foreign";
  name: string;
  anchor: string;
  score: number;
  label: string;
  tone: Tone;
  highlight: string | null;
};

export type KeyPoint = { dimension: string; text: string; tone: Tone };

export type VerdictReport = {
  score: number;
  action: { label: string; tone: Tone };
  summary: string;
  trend: { label: TrendLabel; tone: Tone; detail: string; change20: number | null };
  dimensions: Dimension[];
  pros: KeyPoint[];
  risks: KeyPoint[];
  prices: { close: number; entry1: number | null; exit1: number | null; stopLoss: number | null };
  missing: string[];
  /** 最新國際盤與夜盤 */
  global: {
    us: GlobalQuote[];
    night: NightSession | null;
    adr: AdrQuote | null;
    /** 主要參考的美股指數（電子股看費半，其他看 S&P 500） */
    primary: string | null;
    outlook: { tone: Tone; text: string };
  } | null;
  /** 外資報告重點（由財經新聞標題整理；取不到時為 null） */
  foreign: ForeignReport | null;
};

const WEIGHTS = { technical: 0.3, fundamental: 0.25, chips: 0.15, valuation: 0.1, global: 0.1, foreign: 0.1 } as const;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const pctText = (n: number) => `${n > 0 ? "+" : ""}${fmt(n)}%`;

/** 電子、半導體相關產業和費半、那斯達克連動較高 */
const TECH_INDUSTRY = /半導體|電子|電腦|光電|通信|資訊|電機/;

/** 國際盤與夜盤評分：美股前一交易日、台指期夜盤、ADR */
function globalFactor(snap: GlobalSnapshot, adr: AdrQuote | null, industry: string, name: string) {
  const reasons: Reason[] = [];
  const find = (id: string) => snap.us.find((q) => q.id === id) ?? null;
  const tech = TECH_INDUSTRY.test(industry);
  const primary = (tech ? find("sox") : find("spx")) ?? find("spx") ?? find("nasdaq");
  const add = (text: string, delta: number) =>
    reasons.push({ text, tone: Math.abs(delta) < 1 ? "neutral" : delta > 0 ? "good" : "bad", weight: Math.abs(delta), delta } as Reason & { delta: number });

  if (primary) {
    add(`美股${primary.name}上一交易日 ${pctText(primary.changePct)}${tech && primary.id === "sox" ? "（電子股連動高）" : ""}`, clamp(primary.changePct * 5, -15, 15));
  }
  const nasdaq = find("nasdaq");
  if (tech && nasdaq && primary?.id !== "nasdaq") add(`那斯達克 ${pctText(nasdaq.changePct)}`, clamp(nasdaq.changePct * 2, -5, 5));
  if (snap.night) {
    add(`台指期夜盤 ${pctText(snap.night.changePct)}（${snap.night.time}，${snap.night.note ?? ""}）`, clamp(snap.night.changePct * 8, -16, 16));
  }
  if (adr) {
    add(`${name} ADR（${adr.symbol}）${pctText(adr.changePct)}`, clamp(adr.changePct * 3, -8, 8));
    if (adr.premiumPct !== null) {
      if (adr.premiumPct >= 8) add(`ADR 換算後溢價 ${fmt(adr.premiumPct, 1)}%，美國投資人評價較高`, 3);
      else if (adr.premiumPct < 0) add(`ADR 換算後折價 ${fmt(adr.premiumPct, 1)}%，美國投資人評價較低`, -3);
    }
  }
  if (!reasons.length) return null;
  const deltas = reasons as (Reason & { delta: number })[];
  const score = Math.round(clamp(50 + deltas.reduce((a, r) => a + r.delta, 0), 0, 100));

  // 短線提醒：以夜盤為主（最接近下一個交易日開盤），沒有夜盤時看主要美股指數
  const lead = snap.night?.changePct ?? primary?.changePct ?? 0;
  const leadText = [primary && `${primary.name} ${pctText(primary.changePct)}`, snap.night && `夜盤 ${pctText(snap.night.changePct)}`].filter(Boolean).join("、");
  const outlook: { tone: Tone; text: string } =
    lead <= -1
      ? { tone: "bad", text: `國際盤偏弱（${leadText}），下一個交易日開盤可能承壓；要進場的人可等開盤後止穩再依進場價分批，持有者留意停損，不必急著殺低。` }
      : lead >= 1
        ? { tone: "good", text: `國際盤偏強（${leadText}），下一個交易日開盤可能走高；要進場的人不宜開高追價，等拉回進場價附近再分批。` }
        : { tone: "neutral", text: `國際盤變動不大（${leadText || "—"}），依原本的進出場計畫操作即可。` };

  return {
    score: { score, reasons: deltas.map(({ text, tone, weight }) => ({ text, tone, weight })) } as Score,
    primary: primary?.name ?? null,
    outlook,
  };
}

const fmt = (n: number, digits = 2) => n.toLocaleString("zh-TW", { maximumFractionDigits: digits });

function toneOf(score: number): Tone {
  return score >= 55 ? "good" : score <= 45 ? "bad" : "neutral";
}

function labelOf(score: number): string {
  if (score >= 70) return "偏多";
  if (score >= 55) return "中性偏多";
  if (score > 45) return "中性";
  if (score > 30) return "中性偏弱";
  return "偏弱";
}

/** 依均線排列判斷趨勢 */
function trendOf(t: TechnicalReport): VerdictReport["trend"] {
  const { close } = t;
  const { ma20, ma60, ma240 } = t.ma;
  const base = t.chart.length > 20 ? t.chart[t.chart.length - 21].close : null;
  const change20 = base ? Math.round(((close - base) / base) * 1000) / 10 : null;
  const yearLine = ma240 === null ? "" : close >= ma240 ? "，仍在年線之上" : "，位於年線之下";

  if (ma20 === null || ma60 === null) {
    return { label: "盤整", tone: "neutral", detail: "上市時間較短，均線資料不足，暫以盤整看待", change20 };
  }
  if (close > ma20 && ma20 > ma60) {
    return { label: "多頭趨勢", tone: "good", detail: `股價站上月線、月線在季線之上，均線多頭排列${yearLine}`, change20 };
  }
  if (close < ma20 && ma20 < ma60) {
    return { label: "空頭趨勢", tone: "bad", detail: `股價跌破月線、月線在季線之下，均線空頭排列${yearLine}`, change20 };
  }
  if (close >= ma60 && close < ma20) {
    return { label: "多頭回檔", tone: "neutral", detail: `股價跌破月線但守住季線，屬多頭格局中的回檔${yearLine}`, change20 };
  }
  if (close < ma60 && close >= ma20) {
    return { label: "空頭反彈", tone: "neutral", detail: `股價站回月線但仍在季線之下，屬反彈、尚未轉多${yearLine}`, change20 };
  }
  return { label: "盤整", tone: "neutral", detail: `股價在月線、季線之間來回，方向未明${yearLine}`, change20 };
}

const VALUATION_SCORE: Record<string, number> = { 便宜: 80, 合理偏低: 65, 合理偏高: 45, 昂貴: 25 };

/** 取影響最大的一條理由 */
function strongest(reasons: Reason[], tone?: Tone): Reason | null {
  const pool = reasons.filter((r) => (tone ? r.tone === tone : r.tone !== "neutral"));
  return pool.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0] ?? null;
}

function settle<T>(p: Promise<T>): Promise<T | null> {
  return p.catch((error) => {
    console.warn("[verdict] 部分資料失敗：", error instanceof Error ? error.message : error);
    return null;
  });
}

function decide(score: number, trend: TrendLabel, entry: EntryReport | null): { label: string; tone: Tone; summary: string } {
  const pricey = entry?.status.label === "昂貴";
  const cheapish = entry?.status.label === "便宜" || entry?.status.label === "合理偏低";
  const up = trend === "多頭趨勢" || trend === "多頭回檔";
  const down = trend === "空頭趨勢";
  const e1 = entry?.entry1 != null ? fmt(entry.entry1) : null;
  const x1 = entry?.exit1 != null ? fmt(entry.exit1) : null;
  const sl = entry?.stopLoss != null ? fmt(entry.stopLoss) : null;
  const atEntry = e1 ? `第一批參考 ${e1} 元` : "等待回檔";
  // 現價已經在第一批進場價（含）以下
  const inZone = entry?.entry1 != null && entry.close <= entry.entry1;
  const holdLine = x1 ? `持有者第一停利看 ${x1} 元` : "持有者以移動停利保護獲利";
  const stopLine = sl ? `，跌破 ${sl} 元停損` : "";

  if (score >= 62 && up && !pricey) {
    return {
      label: "偏多，可分批布局",
      tone: "good",
      summary: `趨勢與基本面同步向上，${cheapish ? "評價也不貴，" : ""}可依進場價分批買進（${atEntry}）；${holdLine}${stopLine}。`,
    };
  }
  if (score >= 62 && pricey) {
    return {
      label: "強勢但偏貴，持有續抱",
      tone: "neutral",
      summary: `體質與趨勢不差，但股價已高於昂貴價，不宜追高；${holdLine}，可分批減碼。`,
    };
  }
  if (score >= 50 && !down) {
    return inZone
      ? {
          label: "中性，可小量分批",
          tone: "neutral",
          summary: `多空訊號互見，${up ? "趨勢仍偏多，" : ""}現價已在第一批進場價附近，可先小量布局、保留資金給第二批${entry?.entry2 != null ? `（${fmt(entry.entry2)} 元）` : ""}；${holdLine}${stopLine}。`,
        }
      : {
          label: "中性，等回檔再進場",
          tone: "neutral",
          summary: `多空訊號互見，${up ? "趨勢仍偏多，" : ""}建議等股價回到進場區再分批（${atEntry}）；${holdLine}${stopLine}。`,
        };
  }
  if (score >= 50 && down) {
    return {
      label: "體質不差、趨勢轉弱，等止跌",
      tone: "neutral",
      summary: `基本面或評價條件不差，但均線空頭排列、短線仍在修正；空手者等站回月線再分批（${atEntry}），持有者${sl ? `守住 ${sl} 元停損` : "留意停損"}。`,
    };
  }
  if (score >= 40) {
    return {
      label: down ? "趨勢偏弱，暫時觀望" : "中性偏弱，觀望為宜",
      tone: "bad",
      summary: `${down ? "均線空頭排列，" : ""}整體條件偏弱，空手者先觀望，等站回月線或評價更便宜再說；持有者${sl ? `嚴守 ${sl} 元停損` : "留意停損"}。`,
    };
  }
  return {
    label: "偏空，避開",
    tone: "bad",
    summary: `多數面向轉弱，空手者不宜進場；持有者${sl ? `跌破 ${sl} 元應停損出場` : "宜減碼控制風險"}。`,
  };
}

export async function getVerdictReport(code: string): Promise<VerdictReport> {
  // 技術面是趨勢判斷的核心，失敗就整體失敗；其他面向缺了仍可給出結論
  const [technical, fundamental, chips, entry, overview, snap] = await Promise.all([
    getTechnicalReport(code),
    settle(getFundamentalReport(code)),
    settle(getChipReport(code)),
    settle(getEntryReport(code)),
    settle(getOverview(code)),
    settle(getGlobalSnapshot()),
  ]);
  const [adr, foreign] = await Promise.all([
    settle(getAdr(code, technical.close)),
    settle(getForeignReport(code, overview?.name ?? code, technical.close)),
  ]);
  const gf = snap ? globalFactor(snap, adr, overview?.industry ?? "", overview?.name ?? code) : null;

  const trend = trendOf(technical);
  const missing: string[] = [];
  const dims: Dimension[] = [];
  const add = (key: Dimension["key"], name: string, anchor: string, score: Score | null, highlight?: string | null) => {
    // 沒有分數，或沒有任何評分理由（例如 ETF 沒有財報）就視為缺資料
    if (!score || score.reasons.length === 0) {
      missing.push(name);
      return;
    }
    dims.push({
      key,
      name,
      anchor,
      score: score.score,
      label: labelOf(score.score),
      tone: toneOf(score.score),
      highlight: highlight !== undefined ? highlight : (strongest(score.reasons)?.text ?? null),
    });
  };

  add("technical", "技術面", "#technical", technical.score, trend.detail);
  add("fundamental", "基本面", "#fundamental", fundamental?.score ?? null);
  add("chips", "籌碼面", "#chips", chips?.score ?? null);
  const valScore = entry ? VALUATION_SCORE[entry.status.label] : undefined;
  if (entry && valScore !== undefined) {
    dims.push({
      key: "valuation",
      name: "評價",
      anchor: "#entry",
      score: valScore,
      label: entry.status.label,
      tone: toneOf(valScore),
      highlight: entry.status.detail,
    });
  } else missing.push("評價");
  add("global", "國際盤", "#global", gf?.score ?? null);
  // 中小型股常常沒有外資報告，屬正常情況，不列入「資料取不到」
  if (foreign?.score) add("foreign", "外資報告", "#foreign", foreign.score, foreign.consensus ? foreign.score.reasons[0]?.text ?? null : undefined);

  // 加權平均（缺的面向不計入，權重重新分配）
  const totalWeight = dims.reduce((a, d) => a + WEIGHTS[d.key], 0);
  const score = Math.round(dims.reduce((a, d) => a + d.score * WEIGHTS[d.key], 0) / totalWeight);

  // 主要利多與風險：各面向影響最大的理由，再依影響幅度排序
  const pools: [string, Score | null][] = [
    ["技術面", technical.score],
    ["基本面", fundamental?.score ?? null],
    ["籌碼面", chips?.score ?? null],
    ["國際盤", gf?.score ?? null],
    ["外資報告", foreign?.score ?? null],
  ];
  const pick = (tone: Tone) =>
    pools
      .flatMap(([dimension, s]) =>
        (s?.reasons ?? [])
          .filter((r) => r.tone === tone)
          .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
          .slice(0, 2)
          .map((r) => ({ dimension, text: r.text, tone, weight: r.weight ?? 0 })),
      )
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map(({ dimension, text, tone: t }) => ({ dimension, text, tone: t }));
  const pros = pick("good");
  const risks = pick("bad");
  if (entry?.status.label === "昂貴") risks.unshift({ dimension: "評價", text: entry.status.detail, tone: "bad" });
  if (entry?.status.label === "便宜") pros.unshift({ dimension: "評價", text: entry.status.detail, tone: "good" });

  const decided = decide(score, trend.label, entry);
  const { label, tone } = decided;
  const summary = gf ? `${decided.summary}${gf.outlook.tone === "neutral" ? "" : `短線提醒：${gf.outlook.text}`}` : decided.summary;

  return {
    score,
    action: { label, tone },
    summary,
    trend,
    dimensions: dims,
    pros: pros.slice(0, 3),
    risks: risks.slice(0, 3),
    prices: {
      close: technical.close,
      entry1: entry?.entry1 ?? null,
      exit1: entry?.exit1 ?? null,
      stopLoss: entry?.stopLoss ?? null,
    },
    missing,
    global: snap
      ? { us: snap.us, night: snap.night, adr, primary: gf?.primary ?? null, outlook: gf?.outlook ?? { tone: "neutral", text: "暫時取不到國際盤資料。" } }
      : null,
    foreign: foreign ? { ...foreign, mentions: foreign.mentions.slice(0, 12) } : null,
  };
}
