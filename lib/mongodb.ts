import { MongoClient, type Db } from "mongodb";

// 在開發模式下，Next.js 的 HMR 會重新載入模組；
// 把連線 Promise 掛在 globalThis 上，避免每次熱重載都建立新的連線。
const globalForMongo = globalThis as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
};

let clientPromise: Promise<MongoClient> | undefined;

/**
 * 取得共用的 MongoClient（同一個程序內只會建立一次連線）。
 * 在第一次呼叫時才讀取 MONGODB_URI，避免 build 階段因缺少環境變數而失敗。
 */
export function getMongoClient(): Promise<MongoClient> {
  if (clientPromise) return clientPromise;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("找不到環境變數 MONGODB_URI，請在 .env.local 中設定。");
  }

  if (process.env.NODE_ENV === "development") {
    if (!globalForMongo._mongoClientPromise) {
      globalForMongo._mongoClientPromise = new MongoClient(uri).connect();
    }
    clientPromise = globalForMongo._mongoClientPromise;
  } else {
    clientPromise = new MongoClient(uri).connect();
  }

  // 連線失敗時清除快取，下次呼叫可以重新嘗試連線
  clientPromise.catch(() => {
    clientPromise = undefined;
    globalForMongo._mongoClientPromise = undefined;
  });

  return clientPromise;
}

/**
 * 取得資料庫實例。
 * 未指定 dbName 時，會使用 MONGODB_URI 中的資料庫名稱（若 URI 沒有指定則為 "test"）。
 */
export async function getDb(dbName?: string): Promise<Db> {
  const client = await getMongoClient();
  return client.db(dbName);
}
