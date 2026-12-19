"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { parseProfile } from "@/lib/auth/profile";
import { createSession, safeNext } from "@/lib/auth/session";
import { authenticate, AuthError, createUser } from "@/lib/auth/users";
import { adoptAnonymousSubscriptions, ANON_COOKIE } from "@/lib/subscriptions";

export type AuthFormState = {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "email" | "password" | "confirm", string>>;
  values?: { name?: string; email?: string };
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 把伺服器端的意外錯誤轉成看得懂原因的訊息（不含任何密碼或連線字串內容），
 * 部署到 Vercel 等平台時，不必翻記錄檔也能知道是哪個設定出問題。
 */
function describeServerError(action: "註冊" | "登入", error: unknown): string {
  const name = (error as { name?: string })?.name ?? "";
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("MONGODB_URI")) {
    return `${action}失敗：伺服器沒有設定 MONGODB_URI 環境變數（Vercel 設定後需重新部署 Redeploy）`;
  }
  if (/Invalid scheme|Invalid connection string|URI must include/i.test(message)) {
    return `${action}失敗：MONGODB_URI 格式不正確（請確認沒有多餘的引號或空白，應以 mongodb+srv:// 開頭）`;
  }
  if (/bad auth|Authentication failed/i.test(message)) {
    return `${action}失敗：資料庫帳號或密碼錯誤（請檢查 MONGODB_URI 中的帳號密碼）`;
  }
  if (name === "MongooseServerSelectionError" || name === "MongoServerSelectionError" || /ENOTFOUND|ETIMEDOUT|ECONNREFUSED|querySrv|whitelist/i.test(message)) {
    return `${action}失敗：無法連線到資料庫（請到 MongoDB Atlas 的 Network Access 允許 0.0.0.0/0）`;
  }
  return `${action}暫時無法完成，請稍後再試（${name || "Error"}）`;
}

const field = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/** 把這個瀏覽器在會員功能上線前的匿名訂閱移到會員帳號，並清除舊 cookie */
async function adoptAnonymous(userId: string) {
  const store = await cookies();
  const anon = store.get(ANON_COOKIE)?.value;
  if (!anon) return;
  try {
    await adoptAnonymousSubscriptions(anon, userId);
  } catch (error) {
    console.warn("[auth] 合併匿名訂閱失敗：", error);
    return;
  }
  store.delete(ANON_COOKIE);
}

export async function register(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").trim();
  const password = field(form, "password");
  const confirm = field(form, "confirm");
  const parsed = parseProfile(form);
  const values = { ...parsed.values, email };

  const fieldErrors: AuthFormState["fieldErrors"] = { ...parsed.errors };
  if (!EMAIL_RE.test(email) || email.length > 254) fieldErrors.email = "請輸入有效的 Email";
  if (password.length < 8) fieldErrors.password = "密碼至少需要 8 個字元";
  else if (password.length > 128) fieldErrors.password = "密碼最多 128 個字元";
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) fieldErrors.password = "密碼需同時包含英文字母與數字";
  if (confirm !== password) fieldErrors.confirm = "兩次輸入的密碼不一致";
  if (Object.keys(fieldErrors).length > 0 || !parsed.profile) return { fieldErrors, values };

  let userId: string;
  try {
    const user = await createUser({ ...parsed.profile, email, password });
    userId = user._id.toHexString();
    await createSession(user._id);
  } catch (error) {
    if (error instanceof AuthError) return { fieldErrors: { email: error.message }, values };
    console.error("[auth] 註冊失敗：", error);
    return { error: describeServerError("註冊", error), values };
  }
  await adoptAnonymous(userId);
  redirect(safeNext(field(form, "next")));
}

export async function login(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").trim();
  const password = field(form, "password");
  const values = { email };
  if (!email || !password) return { error: "請輸入 Email 與密碼", values };

  let userId: string;
  try {
    const user = await authenticate(email, password);
    userId = user._id.toHexString();
    await createSession(user._id);
  } catch (error) {
    if (error instanceof AuthError) return { error: error.message, values };
    console.error("[auth] 登入失敗：", error);
    return { error: describeServerError("登入", error), values };
  }
  await adoptAnonymous(userId);
  redirect(safeNext(field(form, "next")));
}
