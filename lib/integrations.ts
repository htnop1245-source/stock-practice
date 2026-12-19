// 使用者自備金鑰的讀寫：AI（Gemini / Claude）與通知管道（Telegram / Discord）
// 金鑰一律加密保存；對外只回傳末四碼等不敏感資訊。

import { decryptSecret, encryptSecret, hintOf } from "@/lib/crypto/secretBox";
import { AiError, verifyAiKey, type AiConfig, type AiProvider } from "@/lib/ai/providers";
import { connectMongo } from "@/lib/mongodb";
import { Integration, type IntegrationDoc } from "@/lib/models/Integration";
import { NotifyError, sendNotification, validateTarget, type NotifyTarget } from "@/lib/notify";

/** 使用者尚未設定 AI 金鑰 */
export class NoAiKeyError extends Error {
  status = 403;
  code = "NO_AI_KEY";
  constructor() {
    super("請先到「設定」頁設定你自己的 AI API key（Gemini 或 Claude），設定後即可使用");
  }
}

/** 使用者尚未設定通知管道 */
export class NoNotifyError extends Error {
  status = 403;
  code = "NO_NOTIFY";
  constructor() {
    super("請先到「設定」頁設定你自己的通知管道（Telegram 或 Discord），設定後即可使用到價通知");
  }
}

export type IntegrationStatus = {
  ai: { provider: AiProvider; model: string; modelOptions: string[]; keyHint: string; verifiedAt: string } | null;
  notify: { channel: "telegram" | "discord"; hint: string; chatId: string | null; verifiedAt: string } | null;
};

async function load(uid: string): Promise<IntegrationDoc | null> {
  await connectMongo();
  return Integration.findById(uid).lean<IntegrationDoc>();
}

export async function getIntegrationStatus(uid: string): Promise<IntegrationStatus> {
  const doc = await load(uid);
  return {
    ai:
      doc?.aiProvider && doc.aiKeyEnc && doc.aiModel
        ? {
            provider: doc.aiProvider,
            model: doc.aiModel,
            modelOptions: doc.aiModelOptions ?? [],
            keyHint: doc.aiKeyHint ?? "",
            verifiedAt: (doc.aiVerifiedAt ?? doc.updatedAt).toISOString(),
          }
        : null,
    notify:
      doc?.notifyChannel && doc.notifySecretEnc
        ? {
            channel: doc.notifyChannel,
            hint: doc.notifyHint ?? "",
            chatId: doc.notifyChatId,
            verifiedAt: (doc.notifyVerifiedAt ?? doc.updatedAt).toISOString(),
          }
        : null,
  };
}

export async function hasAiKey(uid: string) {
  return (await getIntegrationStatus(uid)).ai !== null;
}

// ───────────────────────── AI ─────────────────────────

/**
 * 儲存 AI 設定：先實際呼叫一次驗證金鑰。
 * apiKey 省略時表示只更換模型（沿用已儲存的金鑰）。
 */
export async function saveAiKey(uid: string, provider: AiProvider, apiKey: string | null, model?: string) {
  const doc = await load(uid);
  let key = apiKey?.trim() || null;
  if (!key) {
    if (!doc?.aiKeyEnc || doc.aiProvider !== provider) throw new AiError("請輸入 API key", 400);
    key = decryptSecret(doc.aiKeyEnc);
  }
  if (key.length < 20 || key.length > 300 || /\s/.test(key)) throw new AiError("API key 格式不正確", 400);
  const verified = await verifyAiKey(provider, key, model);
  const now = new Date();
  await Integration.updateOne(
    { _id: uid },
    {
      $set: {
        aiProvider: provider,
        aiModel: verified.model,
        aiModelOptions: verified.options,
        aiKeyEnc: encryptSecret(key),
        aiKeyHint: hintOf(key),
        aiVerifiedAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );
  return getIntegrationStatus(uid);
}

export async function deleteAiKey(uid: string) {
  await connectMongo();
  await Integration.updateOne(
    { _id: uid },
    { $set: { aiProvider: null, aiModel: null, aiModelOptions: [], aiKeyEnc: null, aiKeyHint: null, aiVerifiedAt: null, updatedAt: new Date() } },
  );
  return getIntegrationStatus(uid);
}

/** 取得可呼叫 AI 的設定；未設定時丟出 NoAiKeyError */
export async function getAiConfig(uid: string): Promise<AiConfig> {
  const doc = await load(uid);
  if (!doc?.aiProvider || !doc.aiKeyEnc || !doc.aiModel) throw new NoAiKeyError();
  let apiKey: string;
  try {
    apiKey = decryptSecret(doc.aiKeyEnc);
  } catch {
    throw new AiError("已儲存的 API key 無法解密，請到設定頁重新設定", 400);
  }
  return { provider: doc.aiProvider, model: doc.aiModel, apiKey };
}

// ───────────────────────── 通知 ─────────────────────────

/** 儲存通知管道：先發一則測試訊息，成功才儲存 */
export async function saveNotify(uid: string, input: NotifyTarget) {
  const target = validateTarget(input);
  await sendNotification(target, "✅ 台股分析網：通知管道設定成功，之後的到價通知會傳到這裡。");
  await connectMongo();
  const now = new Date();
  const secret = target.channel === "telegram" ? target.token : target.webhook;
  await Integration.updateOne(
    { _id: uid },
    {
      $set: {
        notifyChannel: target.channel,
        notifySecretEnc: encryptSecret(secret),
        notifyChatId: target.channel === "telegram" ? target.chatId : null,
        notifyHint: hintOf(secret),
        notifyVerifiedAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );
  return getIntegrationStatus(uid);
}

export async function deleteNotify(uid: string) {
  await connectMongo();
  await Integration.updateOne(
    { _id: uid },
    { $set: { notifyChannel: null, notifySecretEnc: null, notifyChatId: null, notifyHint: null, notifyVerifiedAt: null, updatedAt: new Date() } },
  );
  return getIntegrationStatus(uid);
}

/** 取得通知目標；未設定時回傳 null */
export async function getNotifyTarget(uid: string): Promise<NotifyTarget | null> {
  const doc = await load(uid);
  if (!doc?.notifyChannel || !doc.notifySecretEnc) return null;
  const secret = decryptSecret(doc.notifySecretEnc);
  return doc.notifyChannel === "telegram"
    ? { channel: "telegram", token: secret, chatId: doc.notifyChatId ?? "" }
    : { channel: "discord", webhook: secret };
}

export async function sendTestNotification(uid: string) {
  const target = await getNotifyTarget(uid);
  if (!target) throw new NoNotifyError();
  await sendNotification(target, "🔔 台股分析網：這是一則測試通知。");
}

export { NotifyError };
