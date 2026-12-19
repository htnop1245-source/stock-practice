"use client";

import { useEffect, useState } from "react";
import { AiText, api, ApiFailure, BTN_GHOST, BTN_PRIMARY, ErrorNote, NeedSetup, timeText } from "./shared";

type Result = { text: string; model: string; createdAt: string; cached: boolean };

/**
 * AI 研究報告 / 新聞摘要共用面板：
 * 進入頁面時只讀取已產生的結果（不花額度），使用者按下按鈕才呼叫 AI。
 */
export default function AiResultPanel({
  kind,
  code,
  hasKey,
  actionLabel,
  waitHint,
  intro,
}: {
  kind: "report" | "news";
  code: string;
  hasKey: boolean;
  actionLabel: string;
  waitHint: string;
  intro: string;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needKey, setNeedKey] = useState(!hasKey);

  useEffect(() => {
    if (!hasKey) return;
    let alive = true;
    api<Result | null>(`/api/ai/${kind}?code=${encodeURIComponent(code)}`)
      .then((r) => alive && setResult(r))
      .catch((e) => {
        if (alive && e instanceof ApiFailure && e.code === "NO_AI_KEY") setNeedKey(true);
      });
    return () => {
      alive = false;
    };
  }, [kind, code, hasKey]);

  async function run(force: boolean) {
    setLoading(true);
    setError(null);
    try {
      setResult(await api<Result>(`/api/ai/${kind}`, { method: "POST", body: JSON.stringify({ code, force }) }));
    } catch (e) {
      if (e instanceof ApiFailure && e.code === "NO_AI_KEY") setNeedKey(true);
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  if (needKey) return <NeedSetup kind="ai" />;

  return (
    <div className="space-y-3">
      {!result && !loading && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={BTN_PRIMARY} onClick={() => void run(false)}>
            {actionLabel}
          </button>
          <span className="text-xs text-muted">{intro}</span>
        </div>
      )}
      {loading && (
        <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden />
          {waitHint}
        </p>
      )}
      {error && <ErrorNote message={error} />}
      {result && !loading && (
        <>
          <div className="rounded-lg border border-border bg-background px-4 py-3">
            <AiText text={result.text} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {timeText(result.createdAt)} 由 {result.model} 產生{result.cached ? "（已儲存的結果，未重新呼叫 AI）" : ""}
            </span>
            <button type="button" className={BTN_GHOST} onClick={() => void run(true)}>
              重新產生
            </button>
          </div>
        </>
      )}
    </div>
  );
}
