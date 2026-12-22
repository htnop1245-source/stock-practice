// 券商分點操作風格：依「這個分點在這檔股票」近 60 個交易日的每日買賣紀錄判斷，
// 不用網路流傳的固定名單（同一分點在不同股票、不同時期的做法可能完全不同）。
//
//   當日沖：同一天買賣大量互抵（買賣互抵量 ≥ 總量 75%），且沒有持續方向
//   長線　：60 日買賣超方向一致（|淨買賣超| ÷ 每日買賣超絕對值合計 ≥ 0.6），分為長線買方、長線賣方
//   隔日沖：明顯買超後，下一個交易日賣出 ≥ 60%，至少發生 3 次且比例 ≥ 50%
//   短線　：買超後 5 個交易日內賣出一半以上的情況佔一半以上，或買賣方向來回切換
//   不明顯：以上都不符合（例如券商總公司，混合大量不同客戶）
//
// 資料來自富邦 e-Broker 分點明細頁，快取 12 小時。

import { cached, HOUR } from "@/lib/twse/cache";
import { fetchText } from "@/lib/twse/http";
import type { BranchRow, BrokerPeriod } from "./brokers";
import type { Tone } from "./types";

export type BranchStyle = "隔日沖" | "當日沖" | "短線" | "長線" | "不明顯";

export type BranchProfile = {
  style: BranchStyle;
  /** 長線方向：1 = 長線買方、-1 = 長線賣方（其他風格為 0） */
  bias: 1 | -1 | 0;
  activeDays: number;
  dayTradePct: number; // 同日買賣互抵比例（%）
  bigBuys: number; // 明顯買超的天數
  flips: number; // 明顯買超後隔日賣出的次數
  net20: number; // 近 20 個交易日買賣超（張）
  net60: number;
  note: string; // 判斷依據（顯示在提示）
};

type DayRow = { date: string; buy: number; sell: number; net: number };

const num = (s: string) => Number(s.replace(/<[^>]+>|,|&nbsp;|\s/g, "")) || 0;

/** 解析分點明細頁（日期、買進、賣出、買賣總額、買賣超），回傳舊到新 */
export function parseBranchHistory(html: string): DayRow[] {
  const rows: DayRow[] = [];
  const re =
    /<td class="t4n0">\s*(\d{4})\/(\d{2})\/(\d{2})\s*<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>[^<]*<\/td>\s*<td[^>]*>([^<]*)<\/td>/gi;
  for (const m of html.matchAll(re)) {
    rows.push({ date: `${m[1]}-${m[2]}-${m[3]}`, buy: num(m[4]), sell: num(m[5]), net: num(m[6]) });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** 依每日紀錄判斷操作風格（匯出以便測試） */
export function classifyBranch(rows: DayRow[]): BranchProfile | null {
  const act = rows.filter((r) => r.buy + r.sell > 0);
  if (act.length < 5) return null;
  const gross = act.reduce((a, r) => a + r.buy + r.sell, 0);
  const dayTrade = gross ? act.reduce((a, r) => a + 2 * Math.min(r.buy, r.sell), 0) / gross : 0;
  const net60 = act.reduce((a, r) => a + r.net, 0);
  const absNet = act.reduce((a, r) => a + Math.abs(r.net), 0);
  const consistency = absNet ? Math.abs(net60) / absNet : 0;
  const net20 = act.slice(-20).reduce((a, r) => a + r.net, 0);

  // 「明顯買超」：超過這個分點平常單日買賣量的 30%（至少 10 張）
  const sortedGross = act.map((r) => r.buy + r.sell).sort((a, b) => a - b);
  const sig = Math.max(10, sortedGross[Math.floor(sortedGross.length / 2)] * 0.3);
  let bigBuys = 0;
  let flips = 0;
  let quickExits = 0;
  for (let i = 0; i < act.length - 1; i++) {
    const r = act[i];
    if (r.net < sig) continue;
    bigBuys++;
    const next = act[i + 1];
    // 富邦只列有交易的日子：下一筆必須是 4 個日曆天內（跨週末）才算「隔日」
    if (daysBetween(r.date, next.date) <= 4 && next.net <= -0.6 * r.net) flips++;
    const next5 = act.slice(i + 1, i + 6).reduce((a, x) => a + x.net, 0);
    if (next5 <= -0.5 * r.net) quickExits++;
  }
  const flipRate = bigBuys ? flips / bigBuys : 0;
  const exitRate = bigBuys ? quickExits / bigBuys : 0;
  const pct = (n: number) => Math.round(n * 100);

  let style: BranchStyle = "不明顯";
  let note = `近 ${act.length} 個交易日：同日買賣互抵 ${pct(dayTrade)}%，買賣方向一致度 ${pct(consistency)}%`;
  if (dayTrade >= 0.75 && consistency < 0.5) {
    style = "當日沖";
    note = `近 ${act.length} 個交易日有 ${pct(dayTrade)}% 的成交量是同一天買進又賣出`;
  } else if (consistency >= 0.6 && act.length >= 10) {
    style = "長線";
    note = `近 ${act.length} 個交易日方向一致度 ${pct(consistency)}%，累計${net60 >= 0 ? "買超" : "賣超"} ${Math.abs(net60).toLocaleString("zh-TW")} 張`;
  } else if (flips >= 3 && flipRate >= 0.5) {
    style = "隔日沖";
    note = `${bigBuys} 次明顯買超中，有 ${flips} 次在隔天就賣出六成以上`;
  } else if ((bigBuys >= 3 && exitRate >= 0.5) || (consistency < 0.3 && act.length >= 5)) {
    style = "短線";
    note =
      bigBuys >= 3 && exitRate >= 0.5
        ? `${bigBuys} 次明顯買超中，有 ${quickExits} 次在 5 個交易日內賣出一半以上`
        : `買賣方向經常切換（方向一致度 ${pct(consistency)}%）`;
  }
  return {
    style,
    bias: style === "長線" ? (net60 >= 0 ? 1 : -1) : 0,
    activeDays: act.length,
    dayTradePct: pct(dayTrade),
    bigBuys,
    flips,
    net20,
    net60,
    note,
  };
}

function fetchProfile(code: string, row: BranchRow): Promise<BranchProfile | null> {
  const branchId = row.link?.match(/[?&]b=([^&]+)/)?.[1];
  if (!row.link || !branchId) return Promise.resolve(null);
  return cached(`brokers:style:${code}:${branchId}`, 12 * HOUR, async () => {
    // C=3：近 60 日
    const html = await fetchText(`${row.link}&C=3`, { timeoutMs: 20_000, encoding: "big5", skipQueue: true });
    return classifyBranch(parseBranchHistory(html));
  });
}

/** 同時最多 3 個請求，避免對富邦網站造成負擔 */
async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch (error) {
        console.warn("[brokers] 分點明細取得失敗：", error instanceof Error ? error.message : error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

/** 判斷近 1、5 日買賣超前 10 名分點的操作風格，回傳「分點名稱 → 風格」 */
export async function profileBranches(code: string, periods: BrokerPeriod[]): Promise<Map<string, BranchProfile>> {
  const candidates = new Map<string, BranchRow>();
  for (const p of periods.filter((x) => x.days <= 5)) {
    for (const r of [...p.buys.slice(0, 10), ...p.sells.slice(0, 10)]) if (!candidates.has(r.name)) candidates.set(r.name, r);
  }
  const rows = [...candidates.values()];
  const profiles = await pool(rows, 3, (r) => fetchProfile(code, r));
  const map = new Map<string, BranchProfile>();
  rows.forEach((r, i) => {
    if (profiles[i]) map.set(r.name, profiles[i]!);
  });
  return map;
}

// ───────────────────────── 對評分的影響 ─────────────────────────

export type StyleSignal = { text: string; tone: Tone; delta: number };

const fmt = (n: number, d = 0) => n.toLocaleString("zh-TW", { maximumFractionDigits: d });
const names = (rows: BranchRow[]) => rows.slice(0, 3).map((r) => r.name).join("、");

/**
 * 依分點風格產生評分訊號（籌碼面評分與券商分點說明共用）：
 * - 最新一日買超以隔日沖分點為主 → 隔天容易有獲利了結賣壓（扣分）
 * - 長線分點近 20 日持續買進（賣出）→ 加分（扣分）
 * - 近 5 日買超幾乎都是短線、當沖、隔日沖分點 → 籌碼不穩（小扣分）
 */
export function styleSignals(periods: BrokerPeriod[]): StyleSignal[] {
  const out: StyleSignal[] = [];
  const d1 = periods.find((p) => p.days === 1);
  const d5 = periods.find((p) => p.days === 5);
  const d20 = periods.find((p) => p.days === 20);

  // 1. 隔日沖佔最新一日買超的比例
  if (d1?.buys.length) {
    const total = d1.buys.reduce((a, r) => a + r.net, 0);
    const hot = d1.buys.filter((r) => r.profile?.style === "隔日沖");
    const share = total ? hot.reduce((a, r) => a + r.net, 0) / total : 0;
    if (share >= 0.3)
      out.push({ delta: -6, tone: "bad", text: `最新一日買超前 15 名中，隔日沖分點佔 ${fmt(share * 100)}%（${names(hot)}），隔天容易出現獲利了結賣壓` });
    else if (share >= 0.15)
      out.push({ delta: -3, tone: "bad", text: `最新一日買超有 ${fmt(share * 100)}% 來自隔日沖分點（${names(hot)}），留意隔天賣壓` });
  }

  // 2. 長線分點近 20 日的動向（以 20 日成交量衡量是否明顯）
  const seen = new Set<string>();
  const longRows: BranchRow[] = [];
  for (const p of periods) {
    for (const r of [...p.buys, ...p.sells]) {
      if (r.profile?.style === "長線" && !seen.has(r.name)) {
        seen.add(r.name);
        longRows.push(r);
      }
    }
  }
  const vol20 = d20?.volume ?? (d5?.volume ? d5.volume * 4 : null);
  if (longRows.length && vol20) {
    const longNet = longRows.reduce((a, r) => a + (r.profile?.net20 ?? 0), 0);
    const ratio = longNet / vol20;
    const buyers = longRows.filter((r) => (r.profile?.net20 ?? 0) > 0).sort((a, b) => b.profile!.net20 - a.profile!.net20);
    const sellers = longRows.filter((r) => (r.profile?.net20 ?? 0) < 0).sort((a, b) => a.profile!.net20 - b.profile!.net20);
    const pctText = `${fmt(Math.abs(ratio) * 100, 1)}%`;
    if (ratio >= 0.01)
      out.push({ delta: 6, tone: "good", text: `長線分點（${names(buyers)}）近 20 日合計買超 ${fmt(longNet)} 張，佔成交量 ${pctText}，有中長期資金持續布局` });
    else if (ratio >= 0.003)
      out.push({ delta: 3, tone: "good", text: `長線分點近 20 日合計小幅買超 ${fmt(longNet)} 張（${names(buyers)}）` });
    else if (ratio <= -0.01)
      out.push({ delta: -6, tone: "bad", text: `長線分點（${names(sellers)}）近 20 日合計賣超 ${fmt(-longNet)} 張，佔成交量 ${pctText}，中長期資金持續調節` });
    else if (ratio <= -0.003)
      out.push({ delta: -3, tone: "bad", text: `長線分點近 20 日合計小幅賣超 ${fmt(-longNet)} 張（${names(sellers)}）` });
  }

  // 3. 近 5 日買超是否幾乎都是短線資金
  if (d5?.buys.length) {
    const top = d5.buys.slice(0, 10).filter((r) => r.profile);
    if (top.length >= 5) {
      const total = top.reduce((a, r) => a + r.net, 0);
      const shortTerm = top.filter((r) => r.profile && ["隔日沖", "當日沖", "短線"].includes(r.profile.style));
      const share = total ? shortTerm.reduce((a, r) => a + r.net, 0) / total : 0;
      if (share >= 0.7)
        out.push({ delta: -3, tone: "bad", text: `近 5 日買超前 10 名有 ${fmt(share * 100)}% 來自短線、當沖或隔日沖分點，籌碼不穩定、波動可能加大` });
    }
  }
  return out;
}
