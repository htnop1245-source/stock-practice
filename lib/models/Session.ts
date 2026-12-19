import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

// 登入狀態：sessions collection
//   _id 是 cookie token 的 SHA-256 雜湊；到期的 session 由 TTL 索引自動刪除。
const sessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { collection: "sessions", versionKey: false },
);

export type SessionDoc = InferSchemaType<typeof sessionSchema>;

export const Session: Model<SessionDoc> =
  (mongoose.models.Session as Model<SessionDoc>) ?? mongoose.model<SessionDoc>("Session", sessionSchema);
