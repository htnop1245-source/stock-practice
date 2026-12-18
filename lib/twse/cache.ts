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

/**
 * 取得快取資料；過期或不存在時呼叫 fetcher 重新取得並寫入。
 * 若 fetcher 失敗但有舊資料，回傳舊資料（寧可稍舊也不要整頁壞掉）。
 */
export async function cached<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
  const mem = memCache.get(key);
  if (mem && isFresh({ fetchedAt: mem.fetchedAt, ttlMs })) return mem.data as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const task = (async () => {
    let stale: T | undefined;
    try {
      const col = await collection();
      const doc = await col.findOne({ _id: key });
      if (doc) {
        const entry = { data: doc.data, fetchedAt: doc.fetchedAt.getTime(), ttlMs };
        if (isFresh(entry)) {
          memCache.set(key, entry);
          return doc.data as T;
        }
        stale = doc.data as T;
      }
    } catch (error) {
      console.warn(`[cache] 讀取 MongoDB 失敗 (${key})：`, error);
    }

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
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
