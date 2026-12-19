import mongoose from "mongoose";

// 整個專案共用一條 mongoose 連線：
// - 會員、session、訂閱等結構化資料使用 lib/models 中的 mongoose Model
// - 外部 API 快取（lib/twse/cache.ts）等任意結構的資料，透過 getDb() 取得同一條連線的原生 Db
//
// 在開發模式下，Next.js 的 HMR 會重新載入模組；
// 把連線 Promise 掛在 globalThis 上，避免每次熱重載都建立新的連線。
const globalForMongo = globalThis as typeof globalThis & {
  _mongooseConnect?: Promise<typeof mongoose>;
};

/**
 * 連線到 MongoDB（同一個程序內只會建立一次連線）。
 * 在第一次呼叫時才讀取 MONGODB_URI，避免 build 階段因缺少環境變數而失敗。
 */
export function connectMongo(): Promise<typeof mongoose> {
  if (globalForMongo._mongooseConnect) return globalForMongo._mongooseConnect;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("找不到環境變數 MONGODB_URI，請在 .env.local 中設定。");
  }

  // 尚未連線時不要把查詢排隊等待，直接回報錯誤
  mongoose.set("bufferCommands", false);
  const promise = mongoose.connect(uri);
  globalForMongo._mongooseConnect = promise;

  // 連線失敗時清除快取，下次呼叫可以重新嘗試連線
  promise.catch(() => {
    if (globalForMongo._mongooseConnect === promise) globalForMongo._mongooseConnect = undefined;
  });

  return promise;
}

/**
 * 取得原生資料庫實例（與 mongoose 共用同一條連線）。
 * 未指定 dbName 時，會使用 MONGODB_URI 中的資料庫名稱（若 URI 沒有指定則為 "test"）。
 */
export async function getDb(dbName?: string): Promise<mongoose.mongo.Db> {
  const { connection } = await connectMongo();
  return dbName ? connection.getClient().db(dbName) : connection.db!;
}
