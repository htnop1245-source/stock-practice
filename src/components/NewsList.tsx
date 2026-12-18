"use client";

import { useState } from "react";

export type NewsView = {
  title: string;
  link: string;
  source: string;
  feed: "Yahoo股市" | "Google新聞";
  ago: string; // 例如「3 小時前」（伺服器端依請求時間計算）
  dateText: string; // 例如「12/18 15:25」
  isoDate: string | null;
};

const FILTERS = ["全部", "Yahoo股市", "Google新聞"] as const;
const PAGE = 12;

export default function NewsList({ items }: { items: NewsView[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("全部");
  const [shown, setShown] = useState(PAGE);
  const list = filter === "全部" ? items : items.filter((n) => n.feed === filter);
  const counts = (f: (typeof FILTERS)[number]) => (f === "全部" ? items.length : items.filter((n) => n.feed === f).length);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="新聞來源">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => {
              setFilter(f);
              setShown(PAGE);
            }}
            className={`rounded-full border px-3 py-1 text-xs ${
              filter === f ? "border-accent bg-accent text-white" : "border-border bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            {f}（{counts(f)}）
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-muted">目前沒有相關新聞。</p>
      ) : (
        <ul className="divide-y divide-border">
          {list.slice(0, shown).map((n) => (
            <li key={n.link} className="py-2.5">
              <a
                href={n.link}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm leading-snug hover:text-accent hover:underline"
              >
                {n.title}
                <span className="sr-only">（另開新分頁）</span>
              </a>
              <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                <span>{n.source}</span>
                <span aria-hidden>·</span>
                <time dateTime={n.isoDate ?? undefined} title={n.dateText}>
                  {n.ago}
                </time>
                {n.feed === "Google新聞" && (
                  <>
                    <span aria-hidden>·</span>
                    <span>經 Google 新聞</span>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {list.length > shown && (
        <button
          type="button"
          onClick={() => setShown((s) => s + PAGE)}
          className="mt-3 w-full rounded-lg border border-border py-1.5 text-sm text-muted hover:text-foreground"
        >
          顯示更多（還有 {list.length - shown} 則）
        </button>
      )}
    </div>
  );
}
