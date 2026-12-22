// 個股新聞：串接 RSS
//   1. Yahoo 奇摩股市個股新聞 RSS：https://tw.stock.yahoo.com/rss?s=2330
//   2. Google 新聞搜尋 RSS：以「股票名稱 + 代號」搜尋近 30 天新聞
// 合併、去除重複標題後依時間排序，快取在 MongoDB 15 分鐘。

import { cached, MINUTE } from "@/lib/twse/cache";
import { fetchText } from "@/lib/twse/http";

export type NewsItem = {
  title: string;
  link: string;
  source: string; // 媒體名稱，例如「經濟日報」
  feed: "Yahoo股市" | "Google新聞";
  publishedAt: string | null; // ISO
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : null;
}

/** 解析 RSS 2.0 的 <item>，只保留 http(s) 連結 */
function parseRss(xml: string): { title: string; link: string; pubDate: string | null; source: string | null }[] {
  const items: { title: string; link: string; pubDate: string | null; source: string | null }[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const title = tag(block, "title");
    const link = tag(block, "link");
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;
    items.push({ title, link, pubDate: tag(block, "pubDate"), source: tag(block, "source") });
  }
  return items;
}

function toIso(pubDate: string | null): string | null {
  if (!pubDate) return null;
  const t = Date.parse(pubDate);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function yahooFeed(code: string): Promise<NewsItem[]> {
  return cached(`news:yahoo:${code}`, 15 * MINUTE, async () => {
    const xml = await fetchText(`https://tw.stock.yahoo.com/rss?s=${encodeURIComponent(code)}`, 20_000);
    return parseRss(xml).map((it) => ({
      title: it.title,
      link: it.link,
      source: it.source ?? "Yahoo股市",
      feed: "Yahoo股市" as const,
      publishedAt: toIso(it.pubDate),
    }));
  });
}

// 非新聞頁面（個股報價頁、論壇貼文）不列入
const GOOGLE_EXCLUDE = /個股概覽|爆料同學會|股價走勢|即時報價|股票行情|討論區/;

function googleFeed(code: string, name: string): Promise<NewsItem[]> {
  return cached(`news:google:${code}`, 15 * MINUTE, async () => {
    const q = encodeURIComponent(`${name} ${code} when:30d`);
    const xml = await fetchText(`https://news.google.com/rss/search?q=${q}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`, 20_000);
    return parseRss(xml)
      .map((it) => {
        const source = it.source ?? "Google 新聞";
        // Google 新聞標題結尾會附上「 - 媒體名稱」
        const title = it.title.endsWith(` - ${source}`) ? it.title.slice(0, -(source.length + 3)) : it.title;
        return { title, link: it.link, source, feed: "Google新聞" as const, publishedAt: toIso(it.pubDate) };
      })
      .filter((it) => (it.title.includes(name) || it.title.includes(code)) && !GOOGLE_EXCLUDE.test(it.title));
  });
}

/** 去除重複：標題只比對中英數字，避免標點或空白差異 */
const normalize = (title: string) => title.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 40);

export async function getStockNews(code: string, name: string, limit = 60) {
  const [yahoo, google] = await Promise.allSettled([yahooFeed(code), googleFeed(code, name)]);
  const errors: string[] = [];
  if (yahoo.status === "rejected") errors.push("Yahoo股市新聞暫時無法取得");
  if (google.status === "rejected") errors.push("Google 新聞暫時無法取得");
  if (errors.length === 2) throw new Error("新聞來源暫時無法取得，請稍後再試");

  const seen = new Set<string>();
  const items: NewsItem[] = [];
  for (const it of [
    ...(yahoo.status === "fulfilled" ? yahoo.value : []),
    ...(google.status === "fulfilled" ? google.value : []),
  ]) {
    const key = normalize(it.title);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(it);
  }
  items.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return { items: items.slice(0, limit), errors };
}

// ───────────────────────── 族群新聞（近 7 天） ─────────────────────────

// 標題關鍵字：粗略判斷新聞偏多或偏空（只看標題，僅供參考）
const POSITIVE = /漲停|大漲|飆|噴出|創新高|新高|強勢|強攻|看好|樂觀|調升|上修|買超|加碼|受惠|爆發|成長|暢旺|熱銷|擴產|擴廠|大單|訂單|轉強|回溫|吸金|利多|搶進|翻紅|點火|亮燈/;
const NEGATIVE = /跌停|大跌|重挫|崩|下修|調降|賣超|減碼|衰退|疲弱|利空|示警|警訊|庫存|下滑|失守|跌破|承壓|保守|降評|砍單|翻黑|殺盤|倒貨|虧損/;

export type TopicNews = {
  query: string;
  count: number; // 近 7 天新聞數（去重複後）
  positive: number;
  negative: number;
  headlines: NewsItem[]; // 最新幾則
};

/** 以 Google 新聞搜尋某族群近 7 天的新聞並統計標題多空 */
export function getTopicNews(key: string, query: string): Promise<TopicNews> {
  return cached(`news:topic:${key}`, 60 * MINUTE, async () => {
    const q = encodeURIComponent(`${query} when:7d`);
    const xml = await fetchText(`https://news.google.com/rss/search?q=${q}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`, 20_000);
    const seen = new Set<string>();
    const items: NewsItem[] = [];
    for (const it of parseRss(xml)) {
      const source = it.source ?? "Google 新聞";
      const title = it.title.endsWith(` - ${source}`) ? it.title.slice(0, -(source.length + 3)) : it.title;
      if (GOOGLE_EXCLUDE.test(title)) continue;
      const k = normalize(title);
      if (seen.has(k)) continue;
      seen.add(k);
      items.push({ title, link: it.link, source, feed: "Google新聞", publishedAt: toIso(it.pubDate) });
    }
    items.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
    return {
      query,
      count: items.length,
      positive: items.filter((n) => POSITIVE.test(n.title)).length,
      negative: items.filter((n) => NEGATIVE.test(n.title)).length,
      headlines: items.slice(0, 5),
    };
  });
}
/** 標題多空：1 偏多、-1 偏空、0 中性（僅以關鍵字粗略判斷） */
export function headlineTone(title: string): 1 | -1 | 0 {
  const pos = POSITIVE.test(title);
  const neg = NEGATIVE.test(title);
  return pos === neg ? 0 : pos ? 1 : -1;
}
/** Google 新聞搜尋（去除重複標題、非新聞頁面，新到舊） */
export async function searchGoogleNews(query: string): Promise<NewsItem[]> {
  const q = encodeURIComponent(query);
  const xml = await fetchText(`https://news.google.com/rss/search?q=${q}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`, 20_000);
  const seen = new Set<string>();
  const items: NewsItem[] = [];
  for (const it of parseRss(xml)) {
    const source = it.source ?? "Google 新聞";
    const title = it.title.endsWith(` - ${source}`) ? it.title.slice(0, -(source.length + 3)) : it.title;
    if (GOOGLE_EXCLUDE.test(title)) continue;
    const k = normalize(title);
    if (seen.has(k)) continue;
    seen.add(k);
    items.push({ title, link: it.link, source, feed: "Google新聞", publishedAt: toIso(it.pubDate) });
  }
  return items.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
}
