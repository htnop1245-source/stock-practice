// 會員資料：MongoDB 的 users collection（mongoose Model：lib/models/User.ts）
//   { _id, email（唯一、小寫）, name（姓名）, gender（性別）, age（年齡）, passwordHash, createdAt, lastLoginAt, updatedAt }
// 登入失敗紀錄：login_attempts collection（15 分鐘後自動刪除），用來限制暴力猜密碼。

import mongoose from "mongoose";
import { connectMongo } from "@/lib/mongodb";
import { GENDERS, LoginAttempt, User, type Gender, type UserDoc } from "@/lib/models/User";
import { burnPasswordCheck, hashPassword, verifyPassword } from "./password";

export { GENDERS, type Gender, type UserDoc };
export const isGender = (v: unknown): v is Gender => typeof v === "string" && Object.hasOwn(GENDERS, v);

/** 可由會員自行填寫、修改的個人資料 */
export type Profile = { name: string; gender: Gender; age: number };

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export class AuthError extends Error {}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function createUser(input: Profile & { email: string; password: string }): Promise<UserDoc> {
  await connectMongo();
  try {
    const user = await User.create({
      email: normalizeEmail(input.email),
      name: input.name.trim(),
      gender: input.gender,
      age: input.age,
      passwordHash: await hashPassword(input.password),
      createdAt: new Date(),
      lastLoginAt: new Date(),
    });
    return user.toObject();
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AuthError("這個 Email 已經註冊過了，請直接登入");
    throw error;
  }
}

async function isLocked(email: string) {
  const doc = await LoginAttempt.findById(email).lean();
  return !!doc && doc.count >= MAX_FAILURES && doc.expiresAt > new Date();
}

async function recordFailure(email: string) {
  const now = new Date();
  await LoginAttempt.updateOne(
    { _id: email },
    {
      $inc: { count: 1 },
      $setOnInsert: { firstAt: now, expiresAt: new Date(now.getTime() + LOCK_MINUTES * 60_000) },
    },
    { upsert: true },
  );
}

/** 驗證 Email 與密碼；錯誤時一律回覆相同訊息，不透露是 Email 還是密碼錯 */
export async function authenticate(emailInput: string, password: string): Promise<UserDoc> {
  const email = normalizeEmail(emailInput);
  await connectMongo();
  if (await isLocked(email)) {
    throw new AuthError(`登入失敗次數過多，請 ${LOCK_MINUTES} 分鐘後再試`);
  }
  const user = await User.findOne({ email }).lean();
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await burnPasswordCheck(password), false);
  if (!user || !ok) {
    await recordFailure(email);
    throw new AuthError("Email 或密碼錯誤");
  }
  await Promise.all([
    LoginAttempt.deleteOne({ _id: email }),
    User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } }),
  ]);
  return user;
}

export async function findUserById(id: string): Promise<UserDoc | null> {
  if (!mongoose.isObjectIdOrHexString(id)) return null;
  await connectMongo();
  return User.findById(id).lean();
}

export async function updateProfile(id: string, profile: Profile): Promise<void> {
  if (!mongoose.isObjectIdOrHexString(id)) throw new AuthError("找不到會員資料");
  await connectMongo();
  const result = await User.updateOne(
    { _id: id },
    { $set: { name: profile.name.trim(), gender: profile.gender, age: profile.age, updatedAt: new Date() } },
    { runValidators: true },
  );
  if (result.matchedCount === 0) throw new AuthError("找不到會員資料");
}
