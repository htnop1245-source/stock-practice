"use client";

import { useEffect, useRef, useState } from "react";
import { AiText, api, ApiFailure, BTN_PRIMARY, ErrorNote, INPUT, NeedSetup } from "./shared";

type Turn = { role: "user" | "assistant"; content: string };

/** AI 問答：針對這檔股票提問，AI 依網站的分析資料回答（使用使用者自己的金鑰） */
export default function AiChat({ code, name, hasKey }: { code: string; name: string; hasKey: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needKey, setNeedKey] = useState(!hasKey);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [turns, loading]);

  const suggestions = [
    `${name}現在適合進場嗎？`,
    "最大的風險是什麼？",
    "法人最近在買還是賣？",
    "跟同產業比，估值貴不貴？",
  ];

  async function ask(question: string) {
    const q = question.trim();
    if (!q || loading) return;
    const next: Turn[] = [...turns, { role: "user", content: q }];
    setTurns(next);
    setInput("");
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ text: string }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ code, messages: next }),
      });
      setTurns([...next, { role: "assistant", content: res.text }]);
    } catch (e) {
      setTurns(turns); // 失敗時還原，讓使用者可以重問
      setInput(q);
      if (e instanceof ApiFailure && e.code === "NO_AI_KEY") setNeedKey(true);
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  if (needKey) return <NeedSetup kind="ai" />;

  return (
    <div className="space-y-3">
      {turns.length > 0 && (
        <div className="max-h-[28rem] space-y-3 overflow-y-auto rounded-lg border border-border bg-background p-3">
          {turns.map((t, i) =>
            t.role === "user" ? (
              <div key={i} className="ml-auto w-fit max-w-[85%] rounded-lg bg-nav px-3 py-2 text-sm text-nav-fg">
                {t.content}
              </div>
            ) : (
              <div key={i} className="max-w-[95%] rounded-lg bg-surface-2 px-3 py-2">
                <AiText text={t.content} />
              </div>
            ),
          )}
          {loading && <p className="text-sm text-muted" aria-live="polite">AI 思考中…</p>}
          <div ref={endRef} />
        </div>
      )}

      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void ask(s)}
              className="rounded-full border border-border px-3 py-1 text-xs text-muted transition-colors hover:border-border-strong hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <ErrorNote message={error} />}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <label htmlFor={`ask-${code}`} className="sr-only">
          輸入關於 {name} 的問題
        </label>
        <input
          id={`ask-${code}`}
          className={INPUT}
          value={input}
          maxLength={500}
          placeholder={`問問 AI 關於${name}的問題…`}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
        />
        <button type="submit" className={`${BTN_PRIMARY} shrink-0`} disabled={loading || !input.trim()}>
          送出
        </button>
      </form>
      {turns.length > 0 && (
        <button type="button" className="text-xs text-muted hover:text-foreground" onClick={() => setTurns([])} disabled={loading}>
          清除對話
        </button>
      )}
    </div>
  );
}
