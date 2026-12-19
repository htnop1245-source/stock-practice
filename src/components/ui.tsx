import type { Reason, Score } from "@/lib/analysis/types";

export function Card({
  title,
  subtitle,
  aside,
  children,
  id,
}: {
  title: string;
  subtitle?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="min-w-0 scroll-mt-16 rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function scoreLabel(score: number): { label: string; cls: string } {
  if (score >= 70) return { label: "偏多", cls: "bg-up-soft text-up" };
  if (score >= 55) return { label: "中性偏多", cls: "bg-up-soft text-up" };
  if (score > 45) return { label: "中性", cls: "bg-surface-2 text-foreground" };
  if (score > 30) return { label: "中性偏弱", cls: "bg-down-soft text-down" };
  return { label: "偏弱", cls: "bg-down-soft text-down" };
}

export function ScoreBadge({ score }: { score: Score }) {
  const { label, cls } = scoreLabel(score.score);
  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-1.5 ${cls}`}>
      <span className="tabular text-xl font-semibold">{score.score}</span>
      <span className="text-xs">
        / 100
        <br />
        {label}
      </span>
    </div>
  );
}

const TONE_ICON: Record<Reason["tone"], { icon: string; cls: string; sr: string }> = {
  good: { icon: "▲", cls: "text-up", sr: "利多" },
  bad: { icon: "▼", cls: "text-down", sr: "利空" },
  neutral: { icon: "●", cls: "text-muted", sr: "中性" },
};

export function ReasonList({ reasons }: { reasons: Reason[] }) {
  if (!reasons.length) return <p className="text-sm text-muted">資料不足，無法評分。</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {reasons.map((r, i) => {
        const t = TONE_ICON[r.tone];
        return (
          <li key={i} className="flex gap-2">
            <span aria-hidden className={`mt-0.5 text-[10px] ${t.cls}`}>
              {t.icon}
            </span>
            <span>
              <span className="sr-only">{t.sr}：</span>
              {r.text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function Stat({
  label,
  value,
  hint,
  valueClass = "",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  valueClass?: string;
}) {
  return (
    <div className="rounded-lg bg-surface-2 px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className={`tabular mt-0.5 text-base font-semibold ${valueClass}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function SectionSkeleton({ title, message }: { title: string; message?: string }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5" aria-busy="true">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-4 space-y-3">
        <div className="h-4 w-2/3 animate-pulse rounded bg-surface-2" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-2" />
        <div className="h-24 animate-pulse rounded bg-surface-2" />
      </div>
      {message && <p className="mt-3 text-xs text-muted">{message}</p>}
    </section>
  );
}

export function SectionError({ title, error }: { title: string; error: unknown }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-up">資料暫時無法取得</p>
      <p className="mt-1 text-xs text-muted">{error instanceof Error ? error.message : String(error)}</p>
    </section>
  );
}
