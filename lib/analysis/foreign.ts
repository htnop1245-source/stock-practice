// 外資報告重點：外資券商的研究報告本身需付費訂閱，無法直接取得；
// 但台灣財經媒體會即時報導報告重點（券商、評等、目標價），這裡從 Google 新聞搜尋近 90 天的報導標題，
// 解析出「哪家外資、什麼評等、目標價多少、調升或調降」，再彙整成共識目標價與多空傾向。
//
// 限制：只解析標題，可能漏抓或誤判；同一份報告常被多家媒體報導，以「券商」為單位取最新一筆。

import { cached, HOUR } from "@/lib/twse/cache";
import { searchGoogleNews, type NewsItem } from "@/lib/news/rss";
import type { Reason, Score, Tone } from "./types";

export type Rating = "正向" | "中立" | "負向";
export type TargetAction = "調升" | "調降" | "維持";

export type ForeignMention = {
  date: string | null; // YYYY-MM-DD
  brokers: string[]; // 例如 ["摩根士丹利"]；「外資」表示報導未具名
  rating: Rating | null;
  action: TargetAction | null;
  target: number | null;
  title: string;
  link: string;
  source: string;
};

export type BrokerView = {
  broker: string;
  date: string | null;
  rating: Rating | null;
  action: TargetAction | null;
  target: number | null;
  title: string;
  link: string;
};

export type ForeignReport = {
  name: string;
  close: number;
  days: number; // 搜尋區間（天）
  mentions: ForeignMention[]; // 新到舊
  brokers: BrokerView[]; // 每家外資最新觀點（具名券商）
  consensus: {
    count: number; // 納入計算的目標價數
    median: number;
    avg: number;
    high: number;
    low: number;
    upsidePct: number; // 中位數相對現價
  } | null;
  factset: { date: string | null; target: number; eps: number | null; title: string; link: string } | null;
  ratings: Record<Rating, number>;
  actions30d: { up: number; down: number; maintain: number };
  summary: string;
  score: Score | null; // 報導太少時為 null，不納入綜合分數
};

const DAYS = 90;

// 券商名稱（含媒體常用簡稱）→ 正式名稱
const BROKERS: [RegExp, string][] = [
  [/摩根士丹利|大摩|Morgan Stanley/i, "摩根士丹利"],
  [/摩根大通|小摩|JP ?Morgan/i, "摩根大通"],
  [/高盛|Goldman/i, "高盛"],
  [/花旗|Citi/i, "花旗"],
  [/美銀|美林|BofA/i, "美銀"],
  [/瑞銀|UBS/, "瑞銀"],
  [/麥格理|Macquarie/i, "麥格理"],
  [/野村|Nomura/i, "野村"],
  [/[滙匯]豐|HSBC/, "滙豐"],
  [/里昂|CLSA/, "里昂"],
  [/德意志|德銀/, "德意志"],
  [/巴克萊|Barclays/i, "巴克萊"],
  [/[傑杰]富瑞|Jefferies/i, "傑富瑞"],
  [/瑞穗|Mizuho/i, "瑞穗"],
  [/大和證|大和資本|Daiwa/i, "大和"],
  [/伯恩斯坦|Bernstein/i, "伯恩斯坦"],
  [/法巴|法國巴黎/, "法國巴黎"],
  [/星展/, "星展"],
];
const GENERIC_FOREIGN = /外資|美系|日系|歐系|外商/;

// 只看標題，粗略判斷
const POSITIVE_RATING = /買進|優於大盤|加碼|增持|喊買|看多|超越大盤|跑贏|升評/;
const NEUTRAL_RATING = /中立|持有|中性|持平/;
const NEGATIVE_RATING = /賣出|劣於大盤|減碼|減持|看空|看壞|降評|價評雙降/;
const TARGET_UP = /(調升|調高|上調|上修|拉高|提高)[^，。！？、]{0,4}目標價|目標價[^，。！？、]{0,3}(調升|調高|上調|上修|拉高|提高|升至|升到)|升評/;
const TARGET_DOWN = /(調降|下調|下修|砍|調低)[^，。！？、]{0,4}目標價|目標價[^，。！？、]{0,4}(調降|下調|下修|砍|跳水|調低|下殺|降至|降到)|目標價[^，。！？、]{0,2}(反降|卻降|下降)|降評|價評雙降/;
// 未具名「外資」的加碼、減碼多半是指買賣超，不是評等
const FLOW_WORDS = /加碼|減碼|增持|減持/g;
// 標題主角是另一檔被匿名的股票（「這檔」「電子大廠」），目標價不一定是這檔的
const OTHER_STOCK = /這「|「[^」]*(廠|龍頭|這檔|一哥|它)」|這檔|這家/;
// 「降評至持有」「升評至買進」：評等以調整後的結果為準
const RATING_CHANGED_TO = /[升降]評[至到為]?「?(買進|優於大盤|加碼|增持|持有|中立|中性|賣出|劣於大盤|減碼|減持)/;
// 目標價以美元計，通常是美股或 ADR 的報告（例如博通），不是這檔台股
const USD_TARGET = /目標價[^，。！？]{0,6}\d[\d,.]*\s*美元/;
const TARGET_KEEP = /重申|維持|續挺|力挺/;

// 一次列多檔股票的整理文，目標價不一定是這檔的
const ROUNDUP = /\d+\s*檔|一表看|一次看|全解析|全公開|一次評|族群|概念股/;

// 數字（可含千分位、小數，或「1.5萬」「1萬5」「5千」）
const NUMBER = /(\d[\d,]*(?:\.\d+)?)\s*(萬|千)?(\d)?\s*(元)?/g;
const SEPARATOR = /[，。！？、：；｜|「」『』（）()【】〈〉《》\s]/;
const DELTA_VERB = /(砍|跳水|下修|調降|下調|降|上修|調升|調高|加|增|減|漲|跌|挫|蒸發|賠)$/;

function toNumber(m: RegExpMatchArray): number | null {
  const base = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(base)) return null;
  if (m[2] === "萬") return base * 10000 + (m[3] ? Number(m[3]) * 1000 : 0);
  if (m[2] === "千") return base * 1000 + (m[3] ? Number(m[3]) * 100 : 0);
  return base;
}

/** 從標題找出目標價；找不到或有多個不同數字（無法判斷）時回傳 null */
export function extractTarget(title: string, close: number): number | null {
  const found = new Set<number>();
  for (const m of title.matchAll(NUMBER)) {
    if (!m[2] && !m[4]) continue; // 只認「…元」或「萬／千」
    if (m[3] && !m[2]) continue;
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const after = title.slice(end, end + 4);
    if (/^(億|美元|張|%|％|點|倍|萬元|年)/.test(after)) continue;
    // 數字前面同一個片段（遇到標點或空白就截斷）
    const before = title.slice(0, start).trimEnd();
    const seg = before.split(SEPARATOR).pop() ?? "";
    const prefixHit = /目標|上看|喊/.test(seg);
    const suffixHit = /^\s*(元)?\s*目標價/.test(after) || /^目標價/.test(title.slice(end).trimStart());
    if (!prefixHit && !suffixHit) continue;
    if (/EPS|營收|獲利|股價|收盤|市值/i.test(seg) && !/目標/.test(seg)) continue;
    if (DELTA_VERB.test(seg)) continue; // 「砍目標價800元」「目標價跳水1100元」是調整幅度，不是目標價
    // 「最高喊到 7,300 元」是多家外資的最高值；「樂觀情境上看 5,000 元」不是正式目標價
    if (/最高|最低|樂觀|悲觀|情境|情況/.test(seg)) continue;
    const value = toNumber(m);
    if (value === null) continue;
    // 合理範圍檢查：排除年份、ADR 美元價、誤抓的數字
    if (value < close * 0.4 || value > close * 3) continue;
    found.add(value);
  }
  return found.size === 1 ? [...found][0] : null;
}

function brokersIn(title: string): string[] {
  const names = BROKERS.filter(([re]) => re.test(title)).map(([, n]) => n);
  return [...new Set(names)];
}

function ratingOf(title: string): Rating | null {
  const changed = title.match(RATING_CHANGED_TO)?.[1];
  if (changed) return /持有|中立|中性/.test(changed) ? "中立" : /買進|優於|加碼|增持/.test(changed) ? "正向" : "負向";
  if (NEGATIVE_RATING.test(title)) return "負向";
  if (POSITIVE_RATING.test(title)) return "正向";
  if (NEUTRAL_RATING.test(title)) return "中立";
  return null;
}

function actionOf(title: string): TargetAction | null {
  if (TARGET_DOWN.test(title)) return "調降";
  if (TARGET_UP.test(title)) return "調升";
  if (TARGET_KEEP.test(title)) return "維持";
  return null;
}

/** 解析單則標題；和外資報告無關時回傳 null */
export function parseMention(item: NewsItem, name: string, code: string, close: number): ForeignMention | null {
  const t = item.title;
  if (!t.includes(name) && !t.includes(code)) return null;
  if (/Factset|FactSet/i.test(t)) return null; // FactSet 共識另外處理
  if (USD_TARGET.test(t)) return null;
  // 「台積電、川湖…」同時講多檔股票，看法不一定是這檔的
  if (t.includes(`${name}、`) || t.includes(`、${name}`)) return null;
  const named = brokersIn(t);
  if (!named.length && !GENERIC_FOREIGN.test(t)) return null; // 只收外資，不收本土投顧、未具名法人
  const roundup = ROUNDUP.test(t) || OTHER_STOCK.test(t);
  const target = roundup ? null : extractTarget(t, close);
  const rating = ratingOf(named.length ? t : t.replace(FLOW_WORDS, ""));
  const action = actionOf(t);
  if (target === null && rating === null && action === null) return null; // 例如「外資連賣 21 日」是籌碼新聞
  if (!/目標|評等|喊|報告|看好|看多|看空|買進|賣出|中立|持有|大盤|加碼|減碼|降評|升評/.test(named.length ? t : t.replace(FLOW_WORDS, ""))) return null;
  return {
    date: item.publishedAt?.slice(0, 10) ?? null,
    brokers: named.length ? named : ["外資"],
    rating,
    action,
    // 一則標題提到多家外資時無法判斷目標價屬於哪一家
    target: named.length > 1 ? null : target,
    title: t,
    link: item.link,
    source: item.source,
  };
}

function parseFactset(items: NewsItem[], code: string, close: number): ForeignReport["factset"] {
  for (const it of items) {
    if (!/Factset/i.test(it.title) || !it.title.includes(code)) continue;
    const m = it.title.match(/目標價為?\s*([\d,]+(?:\.\d+)?)\s*元/);
    if (!m) continue;
    const target = Number(m[1].replace(/,/g, ""));
    if (!(target > close * 0.4 && target < close * 3)) continue;
    const eps = it.title.match(/EPS預估(?:上修|下修|維持)?至?\s*([\d.]+)\s*元/);
    return { date: it.publishedAt?.slice(0, 10) ?? null, target, eps: eps ? Number(eps[1]) : null, title: it.title, link: it.link };
  }
  return null;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const fmt = (n: number, d = 0) => n.toLocaleString("zh-TW", { maximumFractionDigits: d });
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** 近 90 天個股相關的外資報告報導標題（快取 3 小時） */
function fetchHeadlines(code: string, name: string): Promise<NewsItem[]> {
  return cached(`news:foreign:${code}`, 3 * HOUR, async () => {
    const [a, b] = await Promise.allSettled([
      searchGoogleNews(`${name} 目標價 when:${DAYS}d`),
      searchGoogleNews(`${name} 外資 評等 when:${DAYS}d`),
    ]);
    if (a.status === "rejected" && b.status === "rejected") throw a.reason;
    const seen = new Set<string>();
    return [...(a.status === "fulfilled" ? a.value : []), ...(b.status === "fulfilled" ? b.value : [])]
      .filter((it) => (seen.has(it.link) ? false : (seen.add(it.link), true)))
      .sort((x, y) => (y.publishedAt ?? "").localeCompare(x.publishedAt ?? ""));
  });
}

/** 彙整外資報告重點；close 為目前股價，用來檢查目標價是否合理並計算潛在漲幅 */
export async function getForeignReport(code: string, rawName: string, close: number): Promise<ForeignReport> {
  const name = rawName.replace(/-KY$|-DR$|\*$/i, "").trim();
  const items = await fetchHeadlines(code, name);
  return summarize(items, code, name, close);
}

export function summarize(items: NewsItem[], code: string, name: string, close: number): ForeignReport {
  const cutoff = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
  const mentions = items
    .map((it) => parseMention(it, name, code, close))
    .filter((m): m is ForeignMention => m !== null && (m.date === null || m.date >= cutoff));
  const factset = parseFactset(items, code, close);

  // 每家具名外資取最新一筆；評等、動作若最新一則沒寫，往前找同一家較舊的報導補上
  const byBroker = new Map<string, BrokerView>();
  const targetVotes = new Map<string, { date: string | null; target: number; weight: number }[]>();
  for (const m of mentions) {
    for (const broker of m.brokers) {
      if (broker === "外資") continue;
      const v = byBroker.get(broker);
      if (!v) {
        byBroker.set(broker, { broker, date: m.date, rating: m.rating, action: m.action, target: null, title: m.title, link: m.link });
      } else {
        v.rating ??= m.rating;
        v.action ??= m.action;
      }
      if (m.target !== null) {
        // 有明確動作或評等的報導（「重申」「調升至」「維持買進」）比單純「喊價」可信
        const list = targetVotes.get(broker) ?? [];
        list.push({ date: m.date, target: m.target, weight: m.action || m.rating ? 2 : 1 });
        targetVotes.set(broker, list);
      }
    }
  }
  // 目標價：取該券商最近一次報告前後 14 天內被引用最多次的數字（媒體標題常寫樂觀情境價）
  for (const [broker, votes] of targetVotes) {
    const latest = votes[0].date ?? "";
    const windowStart = latest ? new Date(Date.parse(latest) - 14 * 86_400_000).toISOString().slice(0, 10) : "";
    const tally = new Map<number, number>();
    for (const vote of votes) {
      if ((vote.date ?? "") < windowStart) break;
      tally.set(vote.target, (tally.get(vote.target) ?? 0) + vote.weight);
    }
    // Map 依插入順序（新到舊），同票數時保留較新的
    let best: number | null = null;
    for (const [t, w] of tally) if (best === null || w > tally.get(best)!) best = t;
    byBroker.get(broker)!.target = best;
  }
  const brokers = [...byBroker.values()].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  // 共識目標價：具名外資各取最新目標價；完全沒有具名時改用未具名報導中不重複的目標價
  let targets = brokers.map((b) => b.target).filter((t): t is number => t !== null);
  if (!targets.length) targets = [...new Set(mentions.map((m) => m.target).filter((t): t is number => t !== null))].slice(0, 6);
  const consensus = targets.length
    ? {
        count: targets.length,
        median: median(targets),
        avg: round(targets.reduce((a, b) => a + b, 0) / targets.length, 0),
        high: Math.max(...targets),
        low: Math.min(...targets),
        upsidePct: round(((median(targets) - close) / close) * 100),
      }
    : null;

  // 評等：具名外資看最新一筆；沒有具名時看所有報導
  const ratings: Record<Rating, number> = { 正向: 0, 中立: 0, 負向: 0 };
  const ratingPool = brokers.length ? brokers.map((b) => b.rating) : mentions.map((m) => m.rating);
  for (const r of ratingPool) if (r) ratings[r]++;

  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const actions30d = { up: 0, down: 0, maintain: 0 };
  // 同一家外資同一種動作只算一次（同一份報告會被多家媒體報導）
  const counted = new Set<string>();
  for (const m of mentions) {
    if (!m.action || (m.date ?? "") < since30) continue;
    const key = `${m.brokers.join("/")}:${m.action}:${m.target ?? ""}`;
    if (counted.has(key)) continue;
    counted.add(key);
    if (m.action === "調升") actions30d.up++;
    else if (m.action === "調降") actions30d.down++;
    else actions30d.maintain++;
  }

  return {
    name,
    close,
    days: DAYS,
    mentions,
    brokers,
    consensus,
    factset,
    ratings,
    actions30d,
    summary: describe(name, close, mentions, brokers, consensus, factset, ratings, actions30d),
    score: scoreOf(mentions, consensus, factset, ratings, actions30d, close),
  };
}

function describe(
  name: string,
  close: number,
  mentions: ForeignMention[],
  brokers: BrokerView[],
  consensus: ForeignReport["consensus"],
  factset: ForeignReport["factset"],
  ratings: Record<Rating, number>,
  a: ForeignReport["actions30d"],
): string {
  if (!mentions.length && !factset) {
    return `近 ${DAYS} 天沒有找到${name}的外資報告相關報導（中小型股外資較少發布報告）。`;
  }
  const parts: string[] = [];
  parts.push(
    `近 ${DAYS} 天共有 ${mentions.length} 則外資報告相關報導` +
      (brokers.length ? `，涵蓋 ${brokers.length} 家外資（${brokers.slice(0, 6).map((b) => b.broker).join("、")}${brokers.length > 6 ? "等" : ""}）` : "，多數未具名券商"),
  );
  if (consensus) {
    const up = consensus.upsidePct;
    parts.push(
      `目標價中位數 ${fmt(consensus.median)} 元` +
        (consensus.count > 1 ? `（${fmt(consensus.low)}～${fmt(consensus.high)} 元）` : "") +
        `，${up >= 0 ? `較現價 ${fmt(close, 2)} 元仍有約 ${fmt(up, 1)}% 潛在漲幅` : `已低於現價 ${fmt(close, 2)} 元約 ${fmt(-up, 1)}%，股價可能已反映外資預期`}`,
    );
  }
  const totalRated = ratings.正向 + ratings.中立 + ratings.負向;
  if (totalRated) {
    const stance =
      ratings.正向 > ratings.負向 + ratings.中立 ? "多數偏多" : ratings.負向 > ratings.正向 ? "偏保守" : "看法分歧";
    parts.push(`評等${stance}（正向 ${ratings.正向}、中立 ${ratings.中立}、負向 ${ratings.負向}）`);
  }
  if (a.up || a.down) {
    parts.push(
      `近 30 天目標價調升 ${a.up} 次、調降 ${a.down} 次` +
        (a.up > a.down ? "，外資預期往上修正" : a.down > a.up ? "，外資預期往下修正，需留意" : ""),
    );
  }
  if (factset) {
    parts.push(`FactSet 分析師共識目標價 ${fmt(factset.target)} 元${factset.eps !== null ? `、EPS 預估 ${fmt(factset.eps, 2)} 元` : ""}`);
  }
  return `${parts.join("；")}。`;
}

function scoreOf(
  mentions: ForeignMention[],
  consensus: ForeignReport["consensus"],
  factset: ForeignReport["factset"],
  ratings: Record<Rating, number>,
  a: ForeignReport["actions30d"],
  close: number,
): Score | null {
  // 報導太少時不評分，避免單一則新聞左右綜合建議
  if (mentions.length < 2 && !consensus && !factset) return null;
  const reasons: (Reason & { delta: number })[] = [];
  const add = (text: string, delta: number) => {
    const tone: Tone = Math.abs(delta) < 1 ? "neutral" : delta > 0 ? "good" : "bad";
    reasons.push({ text, tone, weight: Math.abs(delta), delta });
  };

  const target = consensus?.median ?? factset?.target ?? null;
  if (target !== null) {
    const up = ((target - close) / close) * 100;
    const label = consensus ? `外資目標價中位數 ${fmt(target)} 元` : `FactSet 共識目標價 ${fmt(target)} 元`;
    add(up >= 0 ? `${label}，潛在漲幅約 ${fmt(up, 1)}%` : `${label}，已低於現價 ${fmt(-up, 1)}%`, clamp(up * 0.6, -20, 20));
  }
  const total = ratings.正向 + ratings.中立 + ratings.負向;
  if (total) {
    const net = (ratings.正向 - ratings.負向) / total;
    add(`外資評等：正向 ${ratings.正向}、中立 ${ratings.中立}、負向 ${ratings.負向}`, round(net * 12, 0));
  }
  if (a.up || a.down) {
    add(`近 30 天外資目標價調升 ${a.up} 次、調降 ${a.down} 次`, clamp((a.up - a.down) * 4, -12, 12));
  }
  if (!reasons.length) return null;
  const score = Math.round(clamp(50 + reasons.reduce((s, r) => s + r.delta, 0), 0, 100));
  return { score, reasons: reasons.map(({ text, tone, weight }) => ({ text, tone, weight })) };
}
