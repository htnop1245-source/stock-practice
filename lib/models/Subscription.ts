import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

// 關注股票（訂閱）：subscriptions collection
// 一筆文件 = 一位使用者訂閱一檔股票，_id 為「使用者ID:股票代號」避免重複訂閱。
const subscriptionSchema = new Schema(
  {
    _id: { type: String, required: true },
    uid: { type: String, required: true }, // 會員 ID（users._id 的十六進位字串）
    code: { type: String, required: true },
    name: { type: String, required: true },
    market: { type: String, default: "" },
    addedAt: { type: Date, required: true },
    addedPrice: { type: Number, default: null }, // 訂閱當下的收盤價
    targetPrice: { type: Number, default: null }, // 使用者設定的目標進場價
    note: { type: String, default: "", maxlength: 200 },
    updatedAt: { type: Date, required: true },
  },
  { collection: "subscriptions", versionKey: false },
);
subscriptionSchema.index({ uid: 1, addedAt: -1 });

export type SubscriptionDoc = InferSchemaType<typeof subscriptionSchema>;

export const SubscriptionModel: Model<SubscriptionDoc> =
  (mongoose.models.Subscription as Model<SubscriptionDoc>) ??
  mongoose.model<SubscriptionDoc>("Subscription", subscriptionSchema);
