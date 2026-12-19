import { getDb } from "@/lib/mongodb";

// 兩層快取：程序記憶體 + MongoDB（collection: api_cache）。
// - 記憶體層：同一個伺服器程序內重複讀取不必再查資料庫。
// - MongoDB 層：伺服器重啟後仍保留，避免重複打外部 API。
// 同一個 key 同時被多處請求時，只會真的抓一次（in-flight 去重）。

type Entry = { data: unknown; fetchedAt: number; ttlMs: number };

const globalForCache = globalThis as typeof globalThis & {
  _memCache?: Map<string, Entry>;
  _inflight?: Map<string, Promise<unknown>>;
  _cacheIndexReady?: Promise<void>;
};
const memCache = (globalForCache._memCache ??= new Map());
const inflight = (globalForCache._inflight ??= new Map());

const COLLECTION = "api_cache";

async function collection() {
  const db = await getDb();
  const col = db.collection<{ _id: string; data: unknown; fetchedAt: Date; ttlMs: number }>(
    COLLECTION,
  );
  globalForCache._cacheIndexReady ??= col
    .createIndex({ fetchedAt: 1 })
    .then(() => undefined)
    .catch(() => undefined);
  await globalForCache._cacheIndexReady;
  return col;
}

function isFresh(entry: { fetchedAt: number; ttlMs: number }) {
  return Date.now() - entry.fetchedAt < entry.ttlMs;
}

type CacheOptions = {
  /**
   * 過期後仍可直接回傳舊資料的時間（毫秒）。在這段時間內，請求會立刻拿到舊資料，
   * 同時在背景重新抓取，使用者不必等外部 API（stale-while-revalidate）。
   */
  staleWhileRevalidate?: number;
};

/**
 * 取得快取資料；過期或不存在時呼叫 fetcher 重新取得並寫入。
 * 若 fetcher 失敗但有舊資料，回傳舊資料（寧可稍舊也不要整頁壞掉）。
 * 設定 staleWhileRevalidate 時，稍微過期的資料會直接回傳並在背景更新。
 */
export async function cached<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  options: CacheOptions = {},
): Promise<T> {
  const swr = options.staleWhileRevalidate ?? 0;
  const usableStale = (fetchedAt: number) => swr > 0 && Date.now() - fetchedAt < ttlMs + swr;

  const mem = memCache.get(key);
  if (mem && isFresh({ fetchedAt: mem.fetchedAt, ttlMs })) return mem.data as T;
  if (mem && usableStale(mem.fetchedAt)) {
    void revalidate(key, ttlMs, fetcher, mem.data as T).catch(() => undefined);
    return mem.data as T;
  }

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  let stale: T | undefined;
  try {
    const col = await collection();
    const doc = await col.findOne({ _id: key });
    if (doc) {
      const fetchedAt = doc.fetchedAt.getTime();
      const entry = { data: doc.data, fetchedAt, ttlMs };
      if (isFresh(entry)) {
        memCache.set(key, entry);
        return doc.data as T;
      }
      stale = doc.data as T;
      if (usableStale(fetchedAt)) {
        memCache.set(key, entry);
        void revalidate(key, ttlMs, fetcher, stale).catch(() => undefined);
        return stale;
      }
    }
  } catch (error) {
    console.warn(`[cache] 讀取 MongoDB 失敗 (${key})：`, error);
  }

  return revalidate(key, ttlMs, fetcher, stale);
}

/** 重新抓取並寫入兩層快取；同一個 key 同時只會有一個抓取在進行 */
function revalidate<T>(key: string, ttlMs: number, fetcher: () => Promise<T>, stale: T | undefined): Promise<T> {
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const task = (async () => {
    try {
      const data = await fetcher();
      memCache.set(key, { data, fetchedAt: Date.now(), ttlMs });
      try {
        const col = await collection();
        await col.updateOne(
          { _id: key },
          { $set: { data, fetchedAt: new Date(), ttlMs } },
          { upsert: true },
        );
      } catch (error) {
        console.warn(`[cache] 寫入 MongoDB 失敗 (${key})：`, error);
      }
      return data;
    } catch (error) {
      if (stale !== undefined) {
        console.warn(`[cache] 重新抓取失敗，改用舊資料 (${key})：`, error);
        return stale;
      }
      throw error;
    }
  })().finally(() => inflight.delete(key));

  inflight.set(key, task);
  return task;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// 全市場清單（首頁、訂閱、族群分析共用）：過期一天內先回傳舊資料、背景更新
export const MARKET_SWR = { staleWhileRevalidate: DAY };
