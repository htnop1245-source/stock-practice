// AI 功能：個股研究報告、AI 問答、新聞摘要
// 一律使用使用者自己的 API key；網站把已計算好的分析數據整理成文字交給 AI，
// 要求 AI 只根據這些資料回答，避免編造數字。

import {
  getChipReport,
  getEntryReport,
  getFundamentalReport,
  getNewsReport,
  getOverview,
  getTechnicalReport,
} from "@/lib/analysis/report";
import { getVerdictReport } from "@/lib/analysis/verdict";
import { getBrokerReport } from "@/lib/analysis/brokers";
import { getAiConfig } from "@/lib/integrations";
import { connectMongo } from "@/lib/mongodb";
import { AiResult, AiUsage } from "@/lib/models/Integration";
import { AiError, generateText, type ChatTurn } from "./providers";

const DAILY_LIMIT = 100; // 每位使用者每天最多呼叫 AI 次數（保護使用者自己的額度）
const HOUR = 3_600_000;

const n = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : v.toLocaleString("zh-TW", { maximumFractionDigits: digits });
const settle = <T,>(p: Promise<T>) => p.catch(() => null);

function taipeiDate() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date());
}

async function consumeQuota(uid: string) {
  await connectMongo();
  const day = taipeiDate();
  const doc = await AiUsage.findOneAndUpdate(
    { _id: `${uid}:${day}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + 2 * 86_400_000) } },
    { upsert: true, new: true },
  ).lean();
  if ((doc?.count ?? 0) > DAILY_LIMIT) {
    throw new AiError(`今天的 AI 使用次數已達上限（${DAILY_LIMIT} 次），明天再試`, 429);
  }
}

// ───────────────────────── 資料整理 ─────────────────────────

/** 把網站已算好的分析數據整理成給 AI 的資料摘要 */
export async function buildStockContext(code: string): Promise<{ name: string; text: string }> {
  const overview = await getOverview(code);
  const [verdict, entry, fundamental, technical, chips, news] = await Promise.all([
    settle(getVerdictReport(code)),
    settle(getEntryReport(code)),
    settle(getFundamentalReport(code)),
    settle(getTechnicalReport(code)),
    settle(getChipReport(code)),
    settle(getNewsReport(code)),
  ]);
  const q = overview.quote;
  const brokers = await settle(getBrokerReport(code, q.close ?? null));
  const lines: string[] = [];
  lines.push(`# ${overview.name}（${overview.code}）｜${overview.market}｜產業：${overview.industry}`);
  lines.push(`資料日期 ${q.date}；收盤 ${n(q.close)}，漲跌 ${n(q.change)}；本益比 ${n(overview.valuation?.pe)}、股價淨值比 ${n(overview.valuation?.pb)}、殖利率 ${n(overview.valuation?.yield)}%`);

  if (verdict) {
    lines.push(`\n## 網站綜合建議`);
    lines.push(`綜合分數 ${verdict.score}/100；建議：${verdict.action.label}；趨勢：${verdict.trend.label}（${verdict.trend.detail}；近 20 日 ${n(verdict.trend.change20, 1)}%）`);
    lines.push(verdict.dimensions.map((d) => `${d.name} ${d.score} 分（${d.label}）`).join("、"));
  }
  if (verdict?.global) {
    const g = verdict.global;
    lines.push(`\n## 國際盤與台指期夜盤（台北時間）`);
    if (g.night) lines.push(`台指期夜盤（${g.night.contract}）${n(g.night.last)}，${n(g.night.changePct)}%（${g.night.time}，${g.night.note ?? ""}）`);
    if (g.adr) lines.push(`${g.adr.symbol} ADR ${n(g.adr.last)} 美元，${n(g.adr.changePct)}%，換算溢價 ${n(g.adr.premiumPct, 1)}%`);
    lines.push(g.us.map((q) => `${q.name} ${n(q.last)}（${n(q.changePct)}%，${q.time}）`).join("；"));
    lines.push(`短線提醒：${g.outlook.text}`);
  }
  if (verdict?.foreign) {
    const f = verdict.foreign;
    lines.push(`\n## 外資報告重點（由近 ${f.days} 天財經新聞標題整理，非報告原文）`);
    lines.push(f.summary);
    for (const b of f.brokers) {
      lines.push(`- ${b.broker}（${b.date ?? "日期不明"}）：評等 ${b.rating ?? "—"}、目標價動作 ${b.action ?? "—"}、目標價 ${n(b.target, 0)} 元`);
    }
  }
  if (entry) {
    lines.push(`\n## 估價與進出場價`);
    lines.push(`便宜價 ${n(entry.cheap)}／合理價 ${n(entry.fair)}／昂貴價 ${n(entry.expensive)}；目前評價：${entry.status.label}（${entry.status.detail}）`);
    for (const m of entry.methods) lines.push(`- ${m.name}${m.included ? "" : "（未納入）"}：${n(m.cheap)} / ${n(m.fair)} / ${n(m.expensive)}，${m.basis}`);
    lines.push(`第一批進場 ${n(entry.entry1)}、第二批進場 ${n(entry.entry2)}、停損 ${n(entry.stopLoss)}`);
    lines.push(`第一停利 ${n(entry.exit1)}、第二停利 ${n(entry.exit2)}、移動停利 ${n(entry.trailingStop)}（${entry.trailingBasis ?? "—"}）、報酬風險比 ${n(entry.riskReward, 1)}`);
    lines.push(`持有者建議：${entry.exitAdvice.label}，${entry.exitAdvice.detail}`);
  }
  if (fundamental) {
    const f = fundamental;
    lines.push(`\n## 基本面（${f.score.score} 分）`);
    lines.push(`財報期間 ${f.statementPeriod ?? "—"}；近四季 EPS ${n(f.epsTtm)}（前四季 ${n(f.epsTtmPrev)}，成長 ${n(f.epsGrowthPct, 1)}%）；ROE（年化）${n(f.roeAnnualized, 1)}%；負債比 ${n(f.debtRatio, 1)}%；流動比 ${n(f.currentRatio, 1)}%；每股淨值 ${n(f.bvps)}`);
    if (f.cashFlow) lines.push(`近四季營業現金流 ${n(f.cashFlow.operatingTtm)} 億、資本支出 ${n(f.cashFlow.capexTtm)} 億、自由現金流 ${n(f.cashFlow.fcfTtm)} 億`);
    const qs = f.quarters.slice(-6);
    if (qs.length) lines.push(`近幾季（EPS／毛利率／營益率）：${qs.map((r) => `${r.label} ${n(r.eps)}／${n(r.grossMargin, 1)}%／${n(r.opMargin, 1)}%`).join("；")}`);
    const rv = f.revenueHistory.slice(-6);
    if (rv.length) lines.push(`近幾月營收（億元，年增率）：${rv.map((r) => `${r.ym} ${n(r.revenue)}（${n(r.yoyPct, 1)}%）`).join("；")}`);
    lines.push(`現金股利：近一年 ${n(f.annualCashDividend)} 元、近 3 年平均 ${n(f.avgCashDividend3y)} 元`);
    lines.push(...f.score.reasons.map((r) => `- ${r.text}`));
  }
  if (technical) {
    const t = technical;
    lines.push(`\n## 技術面（${t.score.score} 分）`);
    lines.push(`MA5 ${n(t.ma.ma5)}、MA20 ${n(t.ma.ma20)}、MA60 ${n(t.ma.ma60)}、MA120 ${n(t.ma.ma120)}、MA240 ${n(t.ma.ma240)}；RSI ${n(t.rsi, 1)}；K ${n(t.k, 1)} / D ${n(t.d, 1)}；MACD 柱 ${n(t.macd.hist)}；量比 ${n(t.volumeRatio)}`);
    lines.push(`近 60 日高低 ${n(t.high60)} / ${n(t.low60)}；近一年高低 ${n(t.high250)} / ${n(t.low250)}`);
    lines.push(`支撐：${t.supports.slice(0, 4).map((s) => `${s.label} ${n(s.price)}`).join("、") || "—"}；壓力：${t.resistances.slice(0, 4).map((s) => `${s.label} ${n(s.price)}`).join("、") || "—"}`);
    lines.push(...t.score.reasons.map((r) => `- ${r.text}`));
  }
  if (chips) {
    const c = chips;
    lines.push(`\n## 籌碼面（${c.score.score} 分）`);
    lines.push(c.sums.map((s) => `近 ${s.days} 日三大法人：外資 ${n(s.sum.foreign, 0)}、投信 ${n(s.sum.trust, 0)}、自營 ${n(s.sum.dealer, 0)} 張`).join("；"));
    lines.push(`外資連續${c.foreignStreak >= 0 ? "買超" : "賣超"} ${Math.abs(c.foreignStreak)} 日、投信連續${c.trustStreak >= 0 ? "買超" : "賣超"} ${Math.abs(c.trustStreak)} 日`);
    if (c.tdcc[0]) lines.push(`集保（${c.tdcc[0].date}）：千張大戶 ${n(c.tdcc[0].bigHolderPct, 1)}%、散戶（≤50 張）${n(c.tdcc[0].retailPct, 1)}%`);
    lines.push(...c.score.reasons.map((r) => `- ${r.text}`));
  }
  if (brokers?.periods.length) {
    lines.push(`\n## 券商分點進出（主力進出，單位：張）`);
    lines.push(...brokers.insights.map((i) => `- ${i.text}`));
    for (const p of brokers.periods.filter((x) => x.days === 1 || x.days === 5 || x.days === 20)) {
      lines.push(`${p.label}：買超前 5 名 ${p.buys.slice(0, 5).map((r) => `${r.name}${r.profile && r.profile.style !== "不明顯" ? `（${r.profile.style}${r.profile.style === "長線" ? (r.profile.bias > 0 ? "買方" : "賣方") : ""}）` : ""} ${n(r.net, 0)}`).join("、")}；賣超前 5 名 ${p.sells.slice(0, 5).map((r) => `${r.name}${r.profile && r.profile.style !== "不明顯" ? `（${r.profile.style}${r.profile.style === "長線" ? (r.profile.bias > 0 ? "買方" : "賣方") : ""}）` : ""} ${n(-r.net, 0)}`).join("、")}；集中度 ${n(p.concentrationPct, 1)}%`);
    }
  }
  if (news?.items.length) {
    lines.push(`\n## 近期新聞標題`);
    for (const it of news.items.slice(0, 20)) lines.push(`- ${it.publishedAt?.slice(0, 10) ?? ""} ${it.title}（${it.source}）`);
  }
  return { name: overview.name, text: lines.join("\n") };
}

const RULES = `規則：
- 只能根據「資料」中的數字與事實回答；資料沒有的內容就說「資料中沒有」，不要編造數字、事件或新聞內容。
- 一律使用繁體中文（台灣用語），台股慣例：紅色代表上漲、綠色代表下跌。
- 用條列與小標題，簡潔易讀；不要使用表格與程式碼區塊。小標題以「## 」開頭，條列以「- 」開頭，重點可用 **粗體**。
- 這是研究參考，不是投資建議；不要保證報酬，也不要叫使用者「一定要買／賣」。`;

// ───────────────────────── 快取 ─────────────────────────

type Kind = "report" | "news";

export type AiResultView = { text: string; model: string; createdAt: string; cached: boolean };

export async function getCachedResult(uid: string, kind: Kind, code: string): Promise<AiResultView | null> {
  await connectMongo();
  const doc = await AiResult.findById(`${uid}:${kind}:${code}`).lean();
  if (!doc || doc.expiresAt <= new Date()) return null;
  return { text: doc.text, model: doc.model, createdAt: doc.createdAt.toISOString(), cached: true };
}

async function saveResult(uid: string, kind: Kind, code: string, text: string, model: string, ttlMs: number) {
  const now = new Date();
  await AiResult.updateOne(
    { _id: `${uid}:${kind}:${code}` },
    { $set: { uid, text, model, createdAt: now, expiresAt: new Date(now.getTime() + ttlMs) } },
    { upsert: true },
  );
  return { text, model, createdAt: now.toISOString(), cached: false };
}

// ───────────────────────── 功能 ─────────────────────────

/** AI 個股研究報告（6 小時內重用；force 強制重新產生） */
export async function generateStockReport(uid: string, code: string, force = false): Promise<AiResultView> {
  const cfg = await getAiConfig(uid);
  if (!force) {
    const cached = await getCachedResult(uid, "report", code);
    if (cached) return cached;
  }
  await consumeQuota(uid);
  const ctx = await buildStockContext(code);
  const system = `你是台股研究員，替一般投資人撰寫個股研究報告。\n${RULES}`;
  const prompt = `請根據以下資料，撰寫「${ctx.name}（${code}）」的研究報告，依序包含這些小標題：
## 一句話結論
## 投資亮點
## 主要風險
## 趨勢與技術面
## 國際盤與夜盤的影響
## 進出場策略（引用資料中的進場價、停利、停損價位）
## 接下來要觀察的指標
最後一行加上：「以上為依公開資料整理的研究參考，不構成投資建議。」
篇幅約 600～900 字。

資料：
${ctx.text}`;
  const text = await generateText(cfg, system, [{ role: "user", content: prompt }], "medium");
  return saveResult(uid, "report", code, text, cfg.model, 6 * HOUR);
}

/** AI 新聞摘要（3 小時內重用） */
export async function summarizeStockNews(uid: string, code: string, force = false): Promise<AiResultView> {
  const cfg = await getAiConfig(uid);
  if (!force) {
    const cached = await getCachedResult(uid, "news", code);
    if (cached) return cached;
  }
  const news = await getNewsReport(code);
  const weekAgo = Date.now() - 7 * 86_400_000;
  const recent = news.items.filter((it) => !it.publishedAt || Date.parse(it.publishedAt) >= weekAgo).slice(0, 40);
  if (!recent.length) throw new AiError("近 7 天沒有這檔股票的新聞，無法摘要", 404);
  await consumeQuota(uid);
  const system = `你是財經新聞編輯，替投資人快速整理個股新聞。\n${RULES}\n- 你只看得到新聞標題，不要假裝讀過內文；推論時用「標題顯示」「可能」等字眼。`;
  const prompt = `以下是「${news.name}（${news.code}）」近 7 天的新聞標題（日期、標題、來源）。請整理成：
## 三句話重點
## 利多消息
## 利空消息
## 整體氣氛（偏多／中性／偏空，並說明理由）
相同事件的多則報導請合併成一點。

新聞：
${recent.map((it) => `- ${it.publishedAt?.slice(0, 10) ?? "日期不明"}｜${it.title}｜${it.source}`).join("\n")}`;
  const text = await generateText(cfg, system, [{ role: "user", content: prompt }], "low");
  return saveResult(uid, "news", code, text, cfg.model, 3 * HOUR);
}

/** AI 問答：帶入個股資料與最近的對話紀錄 */
export async function answerStockQuestion(uid: string, code: string, history: ChatTurn[]): Promise<{ text: string; model: string }> {
  const cfg = await getAiConfig(uid);
  const turns = history.slice(-10);
  if (!turns.length || turns.at(-1)!.role !== "user") throw new AiError("請輸入問題", 400);
  if (turns[0].role !== "user") turns.shift();
  await consumeQuota(uid);
  const ctx = await buildStockContext(code);
  const system = `你是台股分析助理，回答使用者關於「${ctx.name}（${code}）」的問題。
${RULES}
- 回答控制在 300 字以內，先講結論再補充理由。
- 只回答與投資、這檔股票、產業或財經知識有關的問題；其他問題請禮貌拒絕。

資料：
${ctx.text}`;
  const text = await generateText(cfg, system, turns, "low");
  return { text, model: cfg.model };
}
