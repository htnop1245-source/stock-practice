// 到價通知的發送管道：使用者自己的 Telegram bot 或 Discord webhook
// （LINE Notify 已於 2025 年停止服務，因此不提供）

export type NotifyTarget =
  | { channel: "telegram"; token: string; chatId: string }
  | { channel: "discord"; webhook: string };

export class NotifyError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const TELEGRAM_TOKEN = /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/;
const TELEGRAM_CHAT = /^-?\d{3,20}$|^@[A-Za-z0-9_]{5,32}$/;

/** 檢查格式；Discord 只接受 discord.com 的 webhook 網址，避免伺服器被拿來連到任意網址 */
export function validateTarget(target: NotifyTarget): NotifyTarget {
  if (target.channel === "telegram") {
    const token = target.token.trim();
    const chatId = target.chatId.trim();
    if (!TELEGRAM_TOKEN.test(token)) throw new NotifyError("Telegram bot token 格式不正確（例如 123456789:AAF...）");
    if (!TELEGRAM_CHAT.test(chatId)) throw new NotifyError("Telegram chat ID 格式不正確（應為數字，例如 123456789）");
    return { channel: "telegram", token, chatId };
  }
  let url: URL;
  try {
    url = new URL(target.webhook.trim());
  } catch {
    throw new NotifyError("Discord webhook 網址格式不正確");
  }
  const okHost = ["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"].includes(url.hostname);
  if (url.protocol !== "https:" || !okHost || !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)) {
    throw new NotifyError("請貼上 Discord 頻道設定中的 webhook 網址（https://discord.com/api/webhooks/...）");
  }
  return { channel: "discord", webhook: `${url.origin}${url.pathname}` };
}

export async function sendNotification(target: NotifyTarget, text: string): Promise<void> {
  let res: Response;
  try {
    if (target.channel === "telegram") {
      res = await fetch(`https://api.telegram.org/bot${target.token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: target.chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(15_000),
      });
    } else {
      res = await fetch(target.webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(15_000),
      });
    }
  } catch {
    throw new NotifyError("無法連線到通知服務，請稍後再試", 502);
  }
  if (res.ok) return;
  if (target.channel === "telegram") {
    if (res.status === 401 || res.status === 404) throw new NotifyError("Telegram bot token 無效");
    if (res.status === 400 || res.status === 403) {
      throw new NotifyError("Telegram 無法傳訊給這個 chat ID：請先在 Telegram 對你的 bot 按「開始」（/start），並確認 chat ID 正確");
    }
  } else if (res.status === 401 || res.status === 404) {
    throw new NotifyError("Discord webhook 無效或已被刪除");
  }
  if (res.status === 429) throw new NotifyError("通知服務請求太頻繁，請稍後再試", 429);
  throw new NotifyError(`通知發送失敗（HTTP ${res.status}）`, 502);
}
