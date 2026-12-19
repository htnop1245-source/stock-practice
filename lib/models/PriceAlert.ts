import mongoose, { Schema, type Model, type Types } from "mongoose";

// 到價通知：price_alerts collection
// 股價「漲到」或「跌到」設定價時，透過使用者自己的 Telegram / Discord 發送通知，觸發一次後自動停用。
const priceAlertSchema = new Schema(
  {
    uid: { type: String, required: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    exchange: { type: String, enum: ["tse", "otc"], required: true }, // 證交所 MIS 查價用
    direction: { type: String, enum: ["above", "below"], required: true },
    price: { type: Number, required: true },
    note: { type: String, default: "", maxlength: 100 },
    active: { type: Boolean, default: true },
    createdAt: { type: Date, required: true },
    triggeredAt: { type: Date, default: null },
    triggeredPrice: { type: Number, default: null },
    lastError: { type: String, default: null },
  },
  { collection: "price_alerts", versionKey: false },
);
priceAlertSchema.index({ active: 1 });
priceAlertSchema.index({ uid: 1, createdAt: -1 });

export type PriceAlertDoc = {
  _id: Types.ObjectId;
  uid: string;
  code: string;
  name: string;
  exchange: "tse" | "otc";
  direction: "above" | "below";
  price: number;
  note: string;
  active: boolean;
  createdAt: Date;
  triggeredAt: Date | null;
  triggeredPrice: number | null;
  lastError: string | null;
};

export const PriceAlert: Model<PriceAlertDoc> =
  (mongoose.models.PriceAlert as Model<PriceAlertDoc>) ??
  mongoose.model<PriceAlertDoc>("PriceAlert", priceAlertSchema);
