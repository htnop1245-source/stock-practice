"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, BTN_GHOST, BTN_PRIMARY, ErrorNote, INPUT, timeText } from "./ai/shared";
import { AlertRow, type AlertItem } from "./PriceAlerts";

type AiStatus = { provider: "gemini" | "claude"; model: string; modelOptions: string[]; keyHint: string; verifiedAt: string } | null;
type NotifyStatus = { channel: "telegram" | "discord"; hint: string; chatId: string | null; verifiedAt: string } | null;

const CLAUDE_LABELS: Record<string, string> = {
  "claude-opus-5-5": "Claude Opus 5.5（最佳品質）",
  "claude-sonnet-5-5": "Claude Sonnet 5.5（速度與品質平衡）",
  "claude-haiku-5-5": "Claude Haiku 5.5（最省費用）",
};

function Section({ id, title, desc, children }: { id: string; title: string; desc: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-border bg-surface p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-1 text-sm text-muted">{desc}</div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Saved({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-down-soft px-4 py-3 text-sm">
      <div>{children}</div>
      <button type="button" className={BTN_GHOST} onClick={onRemove}>
        刪除
      </button>
    </div>
  );
}

// ───────────────────────── AI 金鑰 ─────────────────────────

function AiSettings({ initial }: { initial: AiStatus }) {
  const [status, setStatus] = useState(initial);
  const [provider, setProvider] = useState<"gemini" | "claude">(initial?.provider ?? "gemini");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(initial?.model ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!initial);

  async function save(e?: React.FormEvent, onlyModel?: string) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = onlyModel
        ? { provider: status!.provider, model: onlyModel }
        : { provider, apiKey, model: provider === "claude" ? model || undefined : undefined };
      const next = await api<AiStatus>("/api/settings/ai", { method: "PUT", body: JSON.stringify(body) });
      setStatus(next);
      setModel(next?.model ?? "");
      setApiKey("");
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("確定刪除已儲存的 AI API key？")) return;
    await api("/api/settings/ai", { method: "DELETE" });
    setStatus(null);
    setEditing(true);
  }

  return (
    <Section
      id="ai"
      title="AI API key"
      desc={
        <>
          用於 <b>AI 個股研究報告</b>、<b>AI 問答</b>、<b>AI 新聞摘要</b>。費用由你的 Gemini / Claude 帳戶計算；
          金鑰經加密後保存，只在伺服器端呼叫 AI 時使用，網頁上只顯示末四碼。每天最多使用 100 次。
        </>
      }
    >
      {status && !editing && (
        <div className="space-y-3">
          <Saved onRemove={() => void remove()}>
            <span className="font-medium">{status.provider === "claude" ? "Claude" : "Gemini"}</span> 已設定
            <span className="tabular ml-2 text-muted">金鑰 {status.keyHint}</span>
            <span className="ml-2 text-xs text-muted">{timeText(status.verifiedAt)} 驗證成功</span>
          </Saved>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="ai-model" className="mb-1 block text-xs text-muted">使用的模型</label>
              <select
                id="ai-model"
                className={`${INPUT} w-auto`}
                value={model}
                disabled={busy}
                onChange={(e) => {
                  setModel(e.target.value);
                  void save(undefined, e.target.value);
                }}
              >
                {(status.modelOptions.length ? status.modelOptions : [status.model]).map((m) => (
                  <option key={m} value={m}>
                    {CLAUDE_LABELS[m] ?? m}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className={BTN_GHOST} onClick={() => setEditing(true)}>
              更換金鑰
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
            <span>設定完成！現在可以使用 AI 研究報告、AI 問答、AI 新聞摘要。</span>
            <Link href="/ai" className={BTN_PRIMARY}>開始使用 AI 工具 →</Link>
          </div>
          {error && <ErrorNote message={error} />}
        </div>
      )}

      {editing && (
        <form onSubmit={save} className="space-y-3">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-xs text-muted">AI 服務</legend>
            {(["gemini", "claude"] as const).map((p) => (
              <label
                key={p}
                className="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-white"
              >
                <input type="radio" name="provider" value={p} checked={provider === p} onChange={() => setProvider(p)} className="sr-only" />
                {p === "gemini" ? "Google Gemini" : "Anthropic Claude"}
              </label>
            ))}
          </fieldset>
          <div>
            <label htmlFor="ai-key" className="mb-1 block text-xs text-muted">API key</label>
            <input
              id="ai-key"
              type="password"
              autoComplete="off"
              className={INPUT}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={provider === "gemini" ? "AIza…" : "sk-ant-…"}
              required
            />
            <p className="mt-1 text-xs text-muted">
              {provider === "gemini" ? (
                <>到 Google AI Studio（aistudio.google.com）的「Get API key」建立，有免費額度。</>
              ) : (
                <>到 Claude Console（platform.claude.com）的「API Keys」建立，依用量計費。</>
              )}
            </p>
          </div>
          {provider === "claude" && (
            <div>
              <label htmlFor="ai-claude-model" className="mb-1 block text-xs text-muted">模型</label>
              <select id="ai-claude-model" className={`${INPUT} w-auto`} value={model || "claude-opus-5-5"} onChange={(e) => setModel(e.target.value)}>
                {Object.entries(CLAUDE_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {error && <ErrorNote message={error} />}
          <div className="flex gap-2">
            <button type="submit" className={BTN_PRIMARY} disabled={busy || !apiKey.trim()}>
              {busy ? "驗證中…" : "驗證並儲存"}
            </button>
            {status && (
              <button type="button" className={BTN_GHOST} onClick={() => setEditing(false)}>
                取消
              </button>
            )}
          </div>
        </form>
      )}
    </Section>
  );
}

// ───────────────────────── 通知管道 ─────────────────────────

function NotifySettings({ initial, onChange }: { initial: NotifyStatus; onChange: (s: NotifyStatus) => void }) {
  const [status, setStatus] = useState(initial);
  const [channel, setChannel] = useState<"telegram" | "discord">(initial?.channel ?? "telegram");
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [webhook, setWebhook] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(!initial);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = channel === "telegram" ? { channel, token, chatId } : { channel, webhook };
      const next = await api<NotifyStatus>("/api/settings/notify", { method: "PUT", body: JSON.stringify(body) });
      setStatus(next);
      onChange(next);
      setToken("");
      setWebhook("");
      setEditing(false);
      setMessage("已發送一則測試訊息，請確認有收到。");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api("/api/settings/notify/test", { method: "POST" });
      setMessage("測試訊息已送出。");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("確定刪除通知管道？已建立的到價通知將無法發送。")) return;
    await api("/api/settings/notify", { method: "DELETE" });
    setStatus(null);
    onChange(null);
    setEditing(true);
  }

  return (
    <Section
      id="notify"
      title="通知管道"
      desc="用於到價通知。股價到達你設定的價位時，傳訊息到你自己的 Telegram 或 Discord。憑證經加密後保存。"
    >
      {status && !editing && (
        <div className="space-y-3">
          <Saved onRemove={() => void remove()}>
            <span className="font-medium">{status.channel === "telegram" ? "Telegram" : "Discord"}</span> 已設定
            <span className="tabular ml-2 text-muted">
              {status.channel === "telegram" ? `chat ID ${status.chatId}` : `webhook ${status.hint}`}
            </span>
          </Saved>
          <div className="flex gap-2">
            <button type="button" className={BTN_GHOST} onClick={() => void test()} disabled={busy}>
              發送測試訊息
            </button>
            <button type="button" className={BTN_GHOST} onClick={() => setEditing(true)}>
              更換
            </button>
            <Link href="/ai" className={BTN_PRIMARY}>建立到價通知 →</Link>
          </div>
        </div>
      )}

      {editing && (
        <form onSubmit={save} className="space-y-3">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-xs text-muted">通知服務</legend>
            {(["telegram", "discord"] as const).map((c) => (
              <label
                key={c}
                className="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-white"
              >
                <input type="radio" name="channel" value={c} checked={channel === c} onChange={() => setChannel(c)} className="sr-only" />
                {c === "telegram" ? "Telegram" : "Discord"}
              </label>
            ))}
          </fieldset>
          {channel === "telegram" ? (
            <>
              <ol className="list-decimal space-y-0.5 pl-5 text-xs text-muted">
                <li>在 Telegram 搜尋 @BotFather，輸入 /newbot 建立機器人，取得 bot token。</li>
                <li>打開你的機器人按「開始」（/start）。</li>
                <li>搜尋 @userinfobot 並按「開始」，它會回覆你的 chat ID（一串數字）。</li>
              </ol>
              <div>
                <label htmlFor="tg-token" className="mb-1 block text-xs text-muted">Bot token</label>
                <input id="tg-token" type="password" autoComplete="off" className={INPUT} value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AAF…" required />
              </div>
              <div>
                <label htmlFor="tg-chat" className="mb-1 block text-xs text-muted">Chat ID</label>
                <input id="tg-chat" className={`${INPUT} w-60`} value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="123456789" required />
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-muted">Discord 頻道 → 編輯頻道 → 整合 → Webhook → 新 Webhook → 複製 Webhook 網址。</p>
              <div>
                <label htmlFor="dc-hook" className="mb-1 block text-xs text-muted">Webhook 網址</label>
                <input id="dc-hook" type="password" autoComplete="off" className={INPUT} value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" required />
              </div>
            </>
          )}
          {error && <ErrorNote message={error} />}
          <div className="flex gap-2">
            <button type="submit" className={BTN_PRIMARY} disabled={busy}>
              {busy ? "發送測試訊息中…" : "發送測試訊息並儲存"}
            </button>
            {status && (
              <button type="button" className={BTN_GHOST} onClick={() => setEditing(false)}>
                取消
              </button>
            )}
          </div>
        </form>
      )}
      {message && !error && <p className="mt-3 text-sm text-down">{message}</p>}
      {status && !editing && error && <div className="mt-3"><ErrorNote message={error} /></div>}
    </Section>
  );
}

// ───────────────────────── 到價通知清單 ─────────────────────────

function AlertList() {
  const [items, setItems] = useState<AlertItem[] | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ items: AlertItem[] }>("/api/alerts");
    setItems(res.items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 掛載後向 API 讀取清單
    load().catch(() => setItems([]));
  }, [load]);

  return (
    <Section id="alerts" title="我的到價通知" desc="在個股頁的「進出場價評估」下方建立；可一鍵帶入進場價、停利、停損。">
      {items === null ? (
        <p className="text-sm text-muted">載入中…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">還沒有到價通知。</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((a) => (
            <AlertRow
              key={a.id}
              a={a}
              showStock
              onDelete={() => void api(`/api/alerts/${a.id}`, { method: "DELETE" }).then(load)}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

export default function SettingsView({ ai, notify }: { ai: AiStatus; notify: NotifyStatus }) {
  const [hasNotify, setHasNotify] = useState(notify !== null);
  return (
    <div className="space-y-5">
      <AiSettings initial={ai} />
      <NotifySettings initial={notify} onChange={(s) => setHasNotify(s !== null)} />
      {hasNotify && <AlertList />}
    </div>
  );
}
