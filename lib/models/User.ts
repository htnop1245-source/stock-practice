import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

// 會員基本資料：users collection
//   { _id, email（唯一、小寫）, name（姓名）, passwordHash, createdAt, lastLoginAt, updatedAt }

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 30 },
    passwordHash: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastLoginAt: { type: Date, default: null },
    updatedAt: { type: Date },
  },
  { collection: "users", versionKey: false },
);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };

export const User: Model<UserDoc> =
  (mongoose.models.User as Model<UserDoc>) ?? mongoose.model<UserDoc>("User", userSchema);

// 登入失敗紀錄：login_attempts collection（_id 為 Email，15 分鐘後由 TTL 索引自動刪除）
const loginAttemptSchema = new Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    firstAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { collection: "login_attempts", versionKey: false },
);

export type LoginAttemptDoc = InferSchemaType<typeof loginAttemptSchema>;

export const LoginAttempt: Model<LoginAttemptDoc> =
  (mongoose.models.LoginAttempt as Model<LoginAttemptDoc>) ??
  mongoose.model<LoginAttemptDoc>("LoginAttempt", loginAttemptSchema);
