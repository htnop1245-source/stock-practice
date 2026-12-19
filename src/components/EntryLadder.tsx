import type { EntryReport } from "@/lib/analysis/types";
import { fmtPrice } from "./format";

// 價格刻度尺：便宜 / 合理 / 偏高 / 昂貴 四個區間，標出現價、建議進場價、停利與停損。
export default function EntryLadder({ report }: { report: EntryReport }) {
  const { cheap, fair, expensive, close, entry1, entry2, stopLoss, exit1, exit2 } = report;
  const points = [cheap, fair, expensive, close, entry1, entry2, stopLoss, exit1, exit2].filter(
    (v): v is number => v !== null,
  );
  if (points.length < 2) return null;
  const lo = Math.min(...points) * 0.97;
  const hi = Math.max(...points) * 1.03;
  const ratio = (v: number) => (v - lo) / (hi - lo);
  const pos = (v: number) => `${ratio(v) * 100}%`;
  // 文字標籤依位置往內側偏移：最左邊靠左對齊、最右邊靠右對齊，避免在手機上被切掉
  const shift = (v: number) => ({ left: pos(v), transform: `translateX(-${Math.min(100, Math.max(0, ratio(v) * 100))}%)` });
  const width = (a: number, b: number) => `${((b - a) / (hi - lo)) * 100}%`;

  const zones =
    cheap !== null && fair !== null && expensive !== null
      ? [
          { from: lo, to: cheap, label: "便宜", cls: "bg-down-soft" },
          { from: cheap, to: fair, label: "合理偏低", cls: "bg-surface-2" },
          { from: fair, to: expensive, label: "合理偏高", cls: "bg-warn-soft" },
          { from: expensive, to: hi, label: "昂貴", cls: "bg-up-soft" },
        ]
      : [];

  const markers = [
    { v: stopLoss, label: "停損", cls: "bg-muted" },
    { v: entry2, label: "第二批", cls: "bg-accent" },
    { v: entry1, label: "第一批", cls: "bg-accent" },
    { v: exit1, label: "停利一", cls: "bg-up" },
    { v: exit2, label: "停利二", cls: "bg-up" },
  ]
    .filter((m): m is { v: number; label: string; cls: string } => m.v !== null)
    .sort((a, b) => a.v - b.v);

  return (
    <div className="pt-1" aria-hidden>
      {/* 上方：現價標記 */}
      <div className="relative h-9">
        <div className="absolute" style={shift(close)}>
          <div className="tabular whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-xs font-semibold text-surface">
            現價 {fmtPrice(close)}
          </div>
        </div>
        <div className="absolute bottom-0 h-2 w-px bg-foreground" style={{ left: pos(close) }} />
      </div>

      {/* 區間條 */}
      <div className="relative h-7 overflow-hidden rounded-md border border-border">
        {zones.map((z) => (
          <div
            key={z.label}
            className={`absolute inset-y-0 flex items-center justify-center text-[11px] text-muted ${z.cls}`}
            style={{ left: pos(z.from), width: width(z.from, z.to) }}
          >
            <span className="truncate px-1">{z.label}</span>
          </div>
        ))}
        <div className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: pos(close) }} />
      </div>

      {/* 區間邊界價格 */}
      <div className="relative h-5 text-[11px] text-muted">
        {[cheap, fair, expensive].map((v, i) =>
          v === null ? null : (
            <span key={i} className="tabular absolute whitespace-nowrap pt-0.5" style={shift(v)}>
              {fmtPrice(v)}
            </span>
          ),
        )}
      </div>

      {/* 下方：進場、停利與停損標記（依價格排序，分三排錯開避免重疊） */}
      <div className="relative mt-1 h-[4.5rem]">
        {markers.map((m, idx) => (
          <div key={m.label}>
            <div className={`absolute h-2 w-2 -translate-x-1/2 rounded-full ${m.cls}`} style={{ left: pos(m.v), top: (idx % 3) * 22 }} />
            <div className="tabular absolute whitespace-nowrap text-[11px]" style={{ ...shift(m.v), top: (idx % 3) * 22 + 8 }}>
              {m.label} {fmtPrice(m.v)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
