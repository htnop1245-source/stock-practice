// 會員資料：MongoDB 的 users collection
//   { _id, email（唯一、小寫）, name（姓名）, gender（性別）, age（年齡）, passwordHash, createdAt, lastLoginAt, updatedAt }
// 登入失敗紀錄：login_attempts collection（15 分鐘後自動刪除），用來限制暴力猜密碼。

import { ObjectId, type Collection } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { burnPasswordCheck, hashPassword, verifyPassword } from "./password";

export const GENDERS = { male: "男", female: "女", other: "其他", undisclosed: "不透露" } as const;
export type Gender = keyof typeof GENDERS;
export const isGender = (v: unknown): v is Gender => typeof v === "string" && Object.hasOwn(GENDERS, v);

/** 可由會員自行填寫、修改的個人資料 */
export type Profile = { name: string; gender: Gender; age: number };

export type UserDoc = {
  _id: ObjectId;
  email: string;
  name: string; // 姓名
  gender: Gender | null;
  age: number | null;
  updatedAt?: Date;
  passwordHash: string;
  createdAt: Date;
  lastLoginAt: Date | null;
};

type AttemptDoc = { _id: string; count: number; firstAt: Date; expiresAt: Date };

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

let ready: Promise<unknown> | null = null;

async function collections() {
  const db = await getDb();
  const users = db.collection<UserDoc>("users");
  const attempts = db.collection<AttemptDoc>("login_attempts");
  ready ??= Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]).catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  return { users, attempts };
}

export class AuthError extends Error {}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function createUser(input: Profile & { email: string; password: string }): Promise<UserDoc> {
  const { users } = await collections();
  const doc: UserDoc = {
    _id: new ObjectId(),
    email: normalizeEmail(input.email),
    name: input.name.trim(),
    gender: input.gender,
    age: input.age,
    passwordHash: await hashPassword(input.password),
    createdAt: new Date(),
    lastLoginAt: new Date(),
  };
  try {
    await users.insertOne(doc);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AuthError("這個 Email 已經註冊過了，請直接登入");
    throw error;
  }
  return doc;
}

async function isLocked(attempts: Collection<AttemptDoc>, email: string) {
  const doc = await attempts.findOne({ _id: email });
  return !!doc && doc.count >= MAX_FAILURES && doc.expiresAt > new Date();
}

async function recordFailure(attempts: Collection<AttemptDoc>, email: string) {
  const now = new Date();
  await attempts.updateOne(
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
  const { users, attempts } = await collections();
  if (await isLocked(attempts, email)) {
    throw new AuthError(`登入失敗次數過多，請 ${LOCK_MINUTES} 分鐘後再試`);
  }
  const user = await users.findOne({ email });
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await burnPasswordCheck(password), false);
  if (!user || !ok) {
    await recordFailure(attempts, email);
    throw new AuthError("Email 或密碼錯誤");
  }
  await Promise.all([
    attempts.deleteOne({ _id: email }),
    users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } }),
  ]);
  return user;
}

export async function findUserById(id: string): Promise<UserDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { users } = await collections();
  return users.findOne({ _id: new ObjectId(id) });
}

export async function updateProfile(id: string, profile: Profile): Promise<void> {
  if (!ObjectId.isValid(id)) throw new AuthError("找不到會員資料");
  const { users } = await collections();
  const result = await users.updateOne(
    { _id: new ObjectId(id) },
    { $set: { name: profile.name.trim(), gender: profile.gender, age: profile.age, updatedAt: new Date() } },
  );
  if (result.matchedCount === 0) throw new AuthError("找不到會員資料");
}