import mongoose, { Schema, type Model } from "mongoose";

// 使用者自備的外部服務設定：user_integrations collection（一位使用者一筆，_id = 會員 ID）
// - AI：Gemini 或 Claude 的 API key（加密保存），用於 AI 研究報告、AI 問答、新聞摘要
// - 通知：Telegram bot 或 Discord webhook（加密保存），用於到價通知
const integrationSchema = new Schema(
  {
    _id: { type: String, required: true },
    aiProvider: { type: String, enum: ["gemini", "claude", null], default: null },
    aiModel: { type: String, default: null },
    aiModelOptions: { type: [String], default: [] },
    aiKeyEnc: { type: String, default: null },
    aiKeyHint: { type: String, default: null },
    aiVerifiedAt: { type: Date, default: null },
    notifyChannel: { type: String, enum: ["telegram", "discord", null], default: null },
    notifySecretEnc: { type: String, default: null }, // Telegram bot token 或 Discord webhook URL
    notifyChatId: { type: String, default: null }, // Telegram 專用
    notifyHint: { type: String, default: null },
    notifyVerifiedAt: { type: Date, default: null },
    updatedAt: { type: Date, required: true },
  },
  { collection: "user_integrations", versionKey: false },
);

export type IntegrationDoc = {
  _id: string;
  aiProvider: "gemini" | "claude" | null;
  aiModel: string | null;
  aiModelOptions: string[];
  aiKeyEnc: string | null;
  aiKeyHint: string | null;
  aiVerifiedAt: Date | null;
  notifyChannel: "telegram" | "discord" | null;
  notifySecretEnc: string | null;
  notifyChatId: string | null;
  notifyHint: string | null;
  notifyVerifiedAt: Date | null;
  updatedAt: Date;
};

export const Integration: Model<IntegrationDoc> =
  (mongoose.models.Integration as Model<IntegrationDoc>) ??
  mongoose.model<IntegrationDoc>("Integration", integrationSchema);

// AI 結果快取：同一位使用者對同一檔股票的報告 / 新聞摘要，在有效期間內直接重用，節省使用者的 API 額度
const aiResultSchema = new Schema(
  {
    _id: { type: String, required: true }, // uid:kind:code
    uid: { type: String, required: true },
    text: { type: String, required: true },
    model: { type: String, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: "ai_results", versionKey: false },
);
aiResultSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AiResultDoc = { _id: string; uid: string; text: string; model: string; createdAt: Date; expiresAt: Date };

export const AiResult: Model<AiResultDoc> =
  (mongoose.models.AiResult as Model<AiResultDoc>) ?? mongoose.model<AiResultDoc>("AiResult", aiResultSchema);

// AI 每日用量：避免使用者的金鑰被意外大量消耗
const aiUsageSchema = new Schema(
  {
    _id: { type: String, required: true }, // uid:YYYY-MM-DD
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: "ai_usage", versionKey: false },
);
aiUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiUsage: Model<{ _id: string; count: number; expiresAt: Date }> =
  (mongoose.models.AiUsage as Model<{ _id: string; count: number; expiresAt: Date }>) ??
  mongoose.model("AiUsage", aiUsageSchema);
