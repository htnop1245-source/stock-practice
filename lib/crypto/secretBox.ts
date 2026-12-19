// 加密保存使用者提供的 API key / 通知憑證（AES-256-GCM）
//
// 主金鑰放在 .env.local 的 API_KEY_ENCRYPTION_SECRET（32 bytes 的 base64）。
// 資料庫只存密文，即使資料庫外洩也拿不到使用者的金鑰；主金鑰遺失則已存的金鑰無法解密，需請使用者重新設定。

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";

function masterKey(): Buffer {
  const secret = process.env.API_KEY_ENCRYPTION_SECRET?.trim();
  if (!secret) throw new Error("找不到環境變數 API_KEY_ENCRYPTION_SECRET，請在 .env.local 中設定。");
  const raw = Buffer.from(secret, "base64");
  // 不是 32 bytes 的 base64 時，用 SHA-256 導出固定長度的金鑰
  return raw.length === 32 ? raw : createHash("sha256").update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(box: string): string {
  const [version, iv, tag, data] = box.split(":");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("無法辨識的加密格式");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** 只顯示末四碼，例如「…a1B2」 */
export function hintOf(secret: string): string {
  return `…${secret.slice(-4)}`;
}
