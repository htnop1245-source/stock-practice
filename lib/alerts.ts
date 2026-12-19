// 到價通知：建立、列出、刪除，以及盤中背景檢查
//
// 檢查方式：交易時段（週一至週五 09:00–13:35，台北時間）每分鐘向證交所 MIS 查一次即時成交價，
// 到價就用使用者自己的通知管道（Telegram / Discord）發送，並停用該筆通知（只通知一次）。
// 注意：背景檢查跑在網站伺服器裡，伺服器關閉時不會通知。

import { Types } from "mongoose";
import { getOverview, StockNotFoundError } from "@/lib/analysis/report";
import { getNotifyTarget, NoNotifyError } from "@/lib/integrations";
import { connectMongo } from "@/lib/mongodb";
import { PriceAlert, type PriceAlertDoc } from "@/lib/models/PriceAlert";
import { sendNotification } from "@/lib/notify";
import { fetchJson } from "@/lib/twse/http";

const MAX_ACTIVE = 30;

export class AlertError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export type AlertView = {
  id: string;
  code: string;
  name: string;
  direction: "above" | "below";
  price: number;
  note: string;
  active: boolean;
  createdAt: string;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  lastError: string | null;
};

const toView = (a: PriceAlertDoc): AlertView => ({
  id: a._id.toHexString(),
  code: a.code,
  name: a.name,
  direction: a.direction,
  price: a.price,
  note: a.note,
  active: a.active,
  createdAt: a.createdAt.toISOString(),
  triggeredAt: a.triggeredAt?.toISOString() ?? null,
  triggeredPrice: a.triggeredPrice,
  lastError: a.lastError,
});

export async function listAlerts(uid: string, code?: string): Promise<AlertView[]> {
  await connectMongo();
  const rows = await PriceAlert.find({ uid, ...(code ? { code } : {}) })
    .sort({ active: -1, createdAt: -1 })
    .limit(100)
    .lean<PriceAlertDoc[]>();
  return rows.map(toView);
}

export async function createAlert(
  uid: string,
  input: { code: unknown; direction: unknown; price: unknown; note?: unknown },
): Promise<AlertView> {
  const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  if (!/^[0-9A-Z]{4,6}$/.test(code)) throw new AlertError("股票代號格式錯誤");
  if (input.direction !== "above" && input.direction !== "below") throw new AlertError("請選擇「漲到」或「跌到」");
  const price = Number(input.price);
  if (!Number.isFinite(price) || price <= 0 || price > 100_000) throw new AlertError("請輸入正確的價格");
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 100) : "";

  // 必須先設定通知管道
  if (!(await getNotifyTarget(uid))) throw new NoNotifyError();

  let overview;
  try {
    overview = await getOverview(code);
  } catch (error) {
    if (error instanceof StockNotFoundError) throw new AlertError(`找不到股票 ${code}`, 404);
    throw error;
  }
  if (overview.market !== "上市" && overview.market !== "上櫃") throw new AlertError("到價通知目前只支援上市、上櫃股票");

  await connectMongo();
  const active = await PriceAlert.countDocuments({ uid, active: true });
  if (active >= MAX_ACTIVE) throw new AlertError(`同時最多 ${MAX_ACTIVE} 筆啟用中的到價通知，請先刪除不需要的`);

  const doc = await PriceAlert.create({
    uid,
    code,
    name: overview.name,
    exchange: overview.market === "上市" ? "tse" : "otc",
    direction: input.direction,
    price: Math.round(price * 100) / 100,
    note,
    active: true,
    createdAt: new Date(),
  });
  return toView(doc.toObject());
}

export async function deleteAlert(uid: string, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new AlertError("找不到這筆通知", 404);
  await connectMongo();
  const res = await PriceAlert.deleteOne({ _id: new Types.ObjectId(id), uid });
  if (res.deletedCount === 0) throw new AlertError("找不到這筆通知", 404);
}

// ───────────────────────── 背景檢查 ─────────────────────────

/** 是否在台股交易時段（週一至週五 09:00–13:35，台北時間；不含國定假日判斷） */
function inTradingHours(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (get("weekday") === "Sat" || get("weekday") === "Sun") return false;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return minutes >= 9 * 60 && minutes <= 13 * 60 + 35;
}

type MisItem = { c: string; z?: string; b?: string; a?: string };

/** 從證交所 MIS 取得即時成交價（沒有成交時用最佳買價） */
async function fetchLivePrices(keys: string[]): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 50) {
    const exCh = keys.slice(i, i + 50).join("|");
    const url = `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(exCh)}&json=1&delay=0`;
    const body = await fetchJson<{ msgArray?: MisItem[] }>(url, { timeoutMs: 10_000 });
    for (const it of body.msgArray ?? []) {
      const last = Number(it.z);
      const bid = Number(it.b?.split("_")[0]);
      const price = Number.isFinite(last) && last > 0 ? last : Number.isFinite(bid) && bid > 0 ? bid : null;
      if (price !== null) prices.set(it.c, price);
    }
  }
  return prices;
}

export async function checkAlertsOnce(): Promise<number> {
  await connectMongo();
  const alerts = await PriceAlert.find({ active: true }).lean<PriceAlertDoc[]>();
  if (!alerts.length) return 0;
  const keys = [...new Set(alerts.map((a) => `${a.exchange}_${a.code}.tw`))];
  const prices = await fetchLivePrices(keys);
  let sent = 0;
  for (const a of alerts) {
    const price = prices.get(a.code);
    if (price === undefined) continue;
    const hit = a.direction === "above" ? price >= a.price : price <= a.price;
    if (!hit) continue;
    const target = await getNotifyTarget(a.uid).catch(() => null);
    if (!target) {
      await PriceAlert.updateOne({ _id: a._id }, { $set: { lastError: "尚未設定通知管道" } });
      continue;
    }
    const text = [
      `🔔 到價通知｜${a.name}（${a.code}）`,
      `目前 ${price} 元，已${a.direction === "above" ? "漲到" : "跌到"}你設定的 ${a.price} 元`,
      a.note ? `備註：${a.note}` : "",
      "（台股分析網・僅供參考，不構成投資建議）",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await sendNotification(target, text);
      await PriceAlert.updateOne(
        { _id: a._id },
        { $set: { active: false, triggeredAt: new Date(), triggeredPrice: price, lastError: null } },
      );
      sent++;
    } catch (error) {
      await PriceAlert.updateOne(
        { _id: a._id },
        { $set: { lastError: error instanceof Error ? error.message : String(error) } },
      );
    }
  }
  return sent;
}

const globalForAlerts = globalThis as typeof globalThis & { _alertTimer?: ReturnType<typeof setInterval> };

/** 啟動背景檢查（同一個程序只啟動一次） */
export function startAlertChecker() {
  if (globalForAlerts._alertTimer) return;
  let running = false;
  globalForAlerts._alertTimer = setInterval(() => {
    if (running || !inTradingHours()) return;
    running = true;
    checkAlertsOnce()
      .then((sent) => {
        if (sent) console.log(`[alerts] 已發送 ${sent} 則到價通知`);
      })
      .catch((error) => console.warn("[alerts] 檢查失敗：", error instanceof Error ? error.message : error))
      .finally(() => {
        running = false;
      });
  }, 60_000);
}
