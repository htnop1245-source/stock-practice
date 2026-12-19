// 登入狀態（Session）：存在 MongoDB 的 sessions collection
//   瀏覽器 cookie 只放隨機產生的 token；資料庫存的是 token 的 SHA-256 雜湊，
//   即使資料庫外洩也無法直接拿來登入。登出時刪除資料庫紀錄，cookie 立即失效。
//   到期的 session 由 MongoDB TTL 索引自動刪除。

import { createHash, randomBytes } from "node:crypto";
import type mongoose from "mongoose";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { connectMongo } from "@/lib/mongodb";
import { Session } from "@/lib/models/Session";
import { findUserById } from "./users";

export const SESSION_COOKIE = "sp_session";
const SESSION_DAYS = 30;

/** 前端可以看到的使用者資料（不含密碼雜湊等敏感欄位） */
export type SessionUser = { id: string; email: string; name: string };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * 這次請求是不是經由 HTTPS 連進來的（部署在 HTTPS 反向代理後面時由 x-forwarded-proto 告知）。
 * 不能用 NODE_ENV 判斷：正式模式（npm start）用 http://區網IP 連線時，
 * 瀏覽器會丟掉帶 Secure 的 cookie，導致註冊、登入後馬上又變成未登入。
 */
async function isHttpsRequest() {
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim();
  return proto === "https";
}

/** 建立新的登入 session 並寫入 cookie（只能在 Server Action 或 Route Handler 中呼叫） */
export async function createSession(userId: mongoose.Types.ObjectId) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await connectMongo();
  await Session.create({ _id: hashToken(token), userId, createdAt: now, expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: await isHttpsRequest(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** 登出：刪除資料庫中的 session 與 cookie */
export async function deleteSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await connectMongo();
    await Session.deleteOne({ _id: hashToken(token) });
  }
  store.delete(SESSION_COOKIE);
}

/**
 * 取得目前登入的使用者；未登入或 session 已失效回傳 null。
 * 用 React cache 讓同一次請求內多個元件呼叫時只查一次資料庫。
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // io()：告訴 Next.js 接下來是請求時才執行的 I/O（查資料庫、比對現在時間），不做預先渲染
  await io();
  await connectMongo();
  const session = await Session.findById(hashToken(token)).lean();
  if (!session || session.expiresAt <= new Date()) return null;
  const user = await findUserById(session.userId.toHexString());
  if (!user) return null;
  return { id: user._id.toHexString(), email: user.email, name: user.name };
});

/** 頁面使用：未登入時導向登入頁 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** API 使用：未登入時回傳 401 */
export async function requireApiUser(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  return user ?? Response.json({ error: "請先登入" }, { status: 401 });
}

/** 只允許站內相對路徑，避免登入後被導到外部網站（open redirect） */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/dashboard";
  // 首頁是介紹頁；登入後預設進入總覽
  return next === "/" ? "/dashboard" : next;
}
