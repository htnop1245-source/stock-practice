// 股票訂閱：存在 MongoDB 的 subscriptions collection
// 以會員 ID（users._id）識別使用者；會員功能上線前的匿名訂閱會在登入時合併（見 adoptAnonymousSubscriptions）。
// 一筆文件 = 一位使用者訂閱一檔股票，_id 為「使用者ID:股票代號」避免重複訂閱。

import type { Collection } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { getOverview } from "@/lib/analysis/report";
import { getScreenerData, type ScreenerRow } from "@/lib/analysis/screener";

export const ANON_COOKIE = "sp_uid"; // 舊版匿名 ID cookie
export const MAX_SUBSCRIPTIONS = 200;

const CODE_RE = /^[0-9][0-9A-Z]{3,5}$/;
const UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isValidCode = (code: string) => CODE_RE.test(code);
export const isValidUid = (uid: string | undefined): uid is string => !!uid && UID_RE.test(uid);

type SubscriptionDoc = {
  _id: string;
  uid: string;
  code: string;
  name: string;
  market: string;
  addedAt: Date;
  addedPrice: number | null; // 訂閱當下的收盤價
  targetPrice: number | null; // 使用者設定的目標進場價
  note: string;
  updatedAt: Date;
};

/** 回傳給前端的訂閱資料，附上最新行情 */
export type Subscription = {
  code: string;
  name: string;
  market: string;
  addedAt: string;
  addedPrice: number | null;
  targetPrice: number | null;
  note: string;
  quote: {
    date: string | null;
    close: number | null;
    change: number | null;
    changePct: number | null;
    pe: number | null;
    yield: number | null;
    pb: number | null;
    revYoy: number | null;
  } | null;
};

export class SubscriptionError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function collection() {
  const col = (await getDb()).collection<SubscriptionDoc>("subscriptions");
  await ensureIndexes(col);
  return col;
}

let indexesReady: Promise<unknown> | null = null;
function ensureIndexes(col: Collection<SubscriptionDoc>) {
  indexesReady ??= col.createIndex({ uid: 1, addedAt: -1 }).catch((error) => {
    indexesReady = null;
    throw error;
  });
  return indexesReady;
}

/** 全市場行情（上市＋上櫃），用來補上名稱、市場與最新價格 */
async function marketRows(): Promise<Map<string, ScreenerRow & { date: string | null }>> {
  try {
    const data = await getScreenerData();
    return new Map(
      data.rows.map((r) => [r.code, { ...r, date: r.market === "上櫃" ? data.tpexDate : data.date || null }]),
    );
  } catch {
    return new Map();
  }
}

function toSubscription(doc: SubscriptionDoc, row: (ScreenerRow & { date: string | null }) | undefined): Subscription {
  return {
    code: doc.code,
    name: row?.name ?? doc.name,
    market: row?.market ?? doc.market,
    addedAt: doc.addedAt.toISOString(),
    addedPrice: doc.addedPrice,
    targetPrice: doc.targetPrice,
    note: doc.note,
    quote: row
      ? {
          date: row.date,
          close: row.close,
          change: row.change,
          changePct: row.changePct,
          pe: row.pe,
          yield: row.yield,
          pb: row.pb,
          revYoy: row.revYoy,
        }
      : null,
  };
}

export async function listSubscriptions(uid: string): Promise<Subscription[]> {
  const col = await collection();
  const [docs, rows] = await Promise.all([col.find({ uid }).sort({ addedAt: -1 }).toArray(), marketRows()]);
  return docs.map((d) => toSubscription(d, rows.get(d.code)));
}

/** 查詢股票名稱、市場與現價；不在上市櫃清單中（例如興櫃）時改查個股資料 */
async function lookupStock(code: string, rows: Map<string, ScreenerRow>) {
  const row = rows.get(code);
  if (row) return { name: row.name, market: row.market as string, close: row.close };
  try {
    const o = await getOverview(code);
    return { name: o.name, market: o.market, close: o.quote?.close ?? null };
  } catch {
    throw new SubscriptionError(`找不到股票代號 ${code}`, 404);
  }
}

function cleanTarget(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) throw new SubscriptionError("目標價必須是大於 0 的數字", 400);
  return Math.round(n * 100) / 100;
}

function cleanNote(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string") throw new SubscriptionError("備註格式錯誤", 400);
  return value.trim().slice(0, 200);
}

/** 訂閱多檔股票（已訂閱的會略過），回傳新增的數量 */
export async function addSubscriptions(
  uid: string,
  items: { code: string; targetPrice?: unknown; note?: unknown }[],
): Promise<number> {
  const col = await collection();
  const codes = [...new Set(items.map((i) => i.code.toUpperCase()))];
  if (codes.some((c) => !isValidCode(c))) throw new SubscriptionError("股票代號格式錯誤", 400);

  const existing = new Set((await col.find({ uid, code: { $in: codes } }, { projection: { code: 1 } }).toArray()).map((d) => d.code));
  const count = await col.countDocuments({ uid });
  const fresh = items.filter((i, idx) => {
    const code = i.code.toUpperCase();
    return !existing.has(code) && codes.indexOf(code) === idx;
  });
  if (fresh.length === 0) return 0;
  if (count + fresh.length > MAX_SUBSCRIPTIONS) {
    throw new SubscriptionError(`最多只能訂閱 ${MAX_SUBSCRIPTIONS} 檔股票`, 400);
  }

  const rows = await marketRows();
  const now = new Date();
  const docs: SubscriptionDoc[] = [];
  for (const item of fresh) {
    const code = item.code.toUpperCase();
    const stock = await lookupStock(code, rows);
    docs.push({
      _id: `${uid}:${code}`,
      uid,
      code,
      name: stock.name,
      market: stock.market,
      addedAt: now,
      addedPrice: stock.close,
      targetPrice: cleanTarget(item.targetPrice),
      note: cleanNote(item.note),
      updatedAt: now,
    });
  }
  // ordered: false：同時送出兩次相同請求時，重複的那筆會被略過
  await col.insertMany(docs, { ordered: false }).catch((error) => {
    if (error?.code !== 11000) throw error;
  });
  return docs.length;
}

export async function updateSubscription(uid: string, code: string, patch: { targetPrice?: unknown; note?: unknown }) {
  const $set: Partial<SubscriptionDoc> = { updatedAt: new Date() };
  if ("targetPrice" in patch) $set.targetPrice = cleanTarget(patch.targetPrice);
  if ("note" in patch) $set.note = cleanNote(patch.note);
  const col = await collection();
  const result = await col.updateOne({ _id: `${uid}:${code}` }, { $set });
  if (result.matchedCount === 0) throw new SubscriptionError("尚未訂閱這檔股票", 404);
}

export async function removeSubscription(uid: string, code: string) {
  const col = await collection();
  await col.deleteOne({ _id: `${uid}:${code}` });
}

/**
 * 會員功能上線前，訂閱是以瀏覽器匿名 ID 識別。
 * 登入或註冊時，把這個瀏覽器原本的匿名訂閱移到會員帳號下（已訂閱的略過）。
 */
export async function adoptAnonymousSubscriptions(anonUid: string, userId: string): Promise<number> {
  if (!isValidUid(anonUid)) return 0;
  const col = await collection();
  const docs = await col.find({ uid: anonUid }).toArray();
  if (docs.length === 0) return 0;
  const existing = new Set((await col.find({ uid: userId }, { projection: { code: 1 } }).toArray()).map((d) => d.code));
  const moved = docs
    .filter((d) => !existing.has(d.code))
    .map((d) => ({ ...d, _id: `${userId}:${d.code}`, uid: userId }));
  if (moved.length > 0) {
    await col.insertMany(moved, { ordered: false }).catch((error) => {
      if (error?.code !== 11000) throw error;
    });
  }
  await col.deleteMany({ uid: anonUid });
  return moved.length;
}