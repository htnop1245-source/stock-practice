"use client";

import Link from "next/link";

// AI 與到價通知元件共用的樣式、請求與顯示工具

export const INPUT =
  "w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm outline-none transition-shadow focus:border-accent focus:ring-2 focus:ring-accent/15";
export const BTN_PRIMARY =
  "shrink-0 whitespace-nowrap rounded-md bg-nav px-4 py-2 text-sm font-medium text-nav-fg transition-opacity hover:opacity-90 disabled:opacity-50";
export const BTN_GHOST =
  "rounded-md border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:border-border-strong hover:text-foreground disabled:opacity-50";

/** 呼叫自家 API；失敗時丟出含 code（NO_AI_KEY / NO_NOTIFY）的錯誤 */
export class ApiFailure extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
  if (!res.ok) throw new ApiFailure(body?.error ?? `請求失敗（HTTP ${res.status}）`, res.status, body?.code);
  return body as T;
}

/** 尚未設定金鑰時的提示 */
export function NeedSetup({ kind, children }: { kind: "ai" | "notify"; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border-strong bg-surface-2 px-4 py-4 text-sm">
      <p className="font-medium">
        {kind === "ai" ? "這個功能需要你自己的 AI API key" : "這個功能需要你自己的通知管道"}
      </p>
      <p className="mt-1 text-muted">
        {children ??
          (kind === "ai"
            ? "到設定頁填入 Gemini 或 Claude 的 API key，驗證成功後即可使用。費用由你的帳戶計算，網站只會加密保存金鑰。"
            : "到設定頁連結你的 Telegram bot 或 Discord webhook，到價時通知就會傳給你。")}
      </p>
      <Link href={kind === "ai" ? "/settings#ai" : "/settings#notify"} className={`mt-3 inline-block ${BTN_PRIMARY}`}>
        前往設定
      </Link>
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-md bg-up-soft px-3 py-2 text-sm text-up">
      {message}
    </p>
  );
}

/** 把 **粗體** 轉成 <strong> */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

/** 顯示 AI 回覆：支援「## 小標題」「- 條列」「1. 編號」「**粗體**」 */
export function AiText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={blocks.length} className={`space-y-1 pl-5 ${list.ordered ? "list-decimal" : "list-disc"}`}>
        {list.items.map((it, i) => (
          <li key={i}>{inline(it)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)、]\s*(.*)$/);
    if (bullet || numbered) {
      const ordered = !bullet;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      blocks.push(
        <h4 key={blocks.length} className="pt-2 text-sm font-semibold first:pt-0">
          {inline(heading[1].replace(/\*\*/g, ""))}
        </h4>,
      );
    } else {
      blocks.push(<p key={blocks.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="space-y-2 text-sm leading-relaxed">{blocks}</div>;
}

export function timeText(iso: string) {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}
