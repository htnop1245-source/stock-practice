"use client";

// 小型圖表：長條圖、折線圖。皆支援滑鼠 / 方向鍵讀值、數值圖例。
// 色彩使用已驗證的 --series-1/2/3；單一數列不顯示圖例。

import { useEffect, useRef, useState } from "react";
import { fmtNum } from "./format";

const PAD = { left: 8, right: 56, top: 10, bottom: 22 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 0.5) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

function useHover(n: number) {
  const [hover, setHover] = useState<number | null>(null);
  const onKey = (e: React.KeyboardEvent) => {
    const cur = hover ?? n - 1;
    if (e.key === "ArrowLeft") setHover(Math.max(0, cur - 1));
    else if (e.key === "ArrowRight") setHover(Math.min(n - 1, cur + 1));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  };
  return { hover, setHover, onKey };
}

function Tooltip({ x, width, children }: { x: number; width: number; children: React.ReactNode }) {
  const left = x > width / 2;
  return (
    <div
      className="pointer-events-none absolute top-1 z-10 rounded-md border border-border bg-surface px-2 py-1 text-xs shadow-sm"
      style={left ? { right: width - x + 10 } : { left: x + 10 }}
    >
      {children}
    </div>
  );
}

// ───────────────────────── 長條圖 ─────────────────────────

export type BarDatum = { label: string; value: number | null; details?: string[] };

export function BarChart({
  data,
  height = 180,
  unit = "",
  digits = 2,
  ariaLabel,
}: {
  data: BarDatum[];
  height?: number;
  unit?: string;
  digits?: number;
  ariaLabel: string;
}) {
  const { ref, width } = useWidth();
  const { hover, setHover, onKey } = useHover(data.length);
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  if (!values.length) return <p className="text-sm text-muted">無資料</p>;

  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const ticks = niceTicks(min, max);
  const lo = Math.min(min, ticks[0]);
  const hi = Math.max(max, ticks.at(-1)!);
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const step = innerW / data.length;
  const barW = Math.max(2, Math.min(28, step * 0.7));
  const x = (i: number) => PAD.left + step * (i + 0.5);
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * innerH;
  const labelEvery = Math.ceil(data.length / Math.max(1, Math.floor(innerW / 56)));
  const active = hover ?? data.length - 1;
  const a = data[active];

  return (
    <div ref={ref} className="relative">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`${ariaLabel}。使用左右方向鍵逐筆檢視。`}
        tabIndex={0}
        className="block outline-none focus-visible:ring-2 focus-visible:ring-accent"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const i = Math.floor((e.clientX - rect.left - PAD.left) / step);
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--muted)" : "var(--grid)"} />
            <text x={PAD.left + innerW + 6} y={y(t) + 4} fontSize="11" fill="var(--muted)" className="tabular">
              {fmtNum(t, Math.abs(t) < 10 ? 1 : 0)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          if (d.value === null) return null;
          const top = y(Math.max(0, d.value));
          const h = Math.max(1, Math.abs(y(d.value) - y(0)));
          return (
            <rect
              key={d.label}
              x={x(i) - barW / 2}
              y={top}
              width={barW}
              height={h}
              rx={Math.min(4, barW / 2)}
              fill={d.value >= 0 ? "var(--series-1)" : "var(--muted)"}
              opacity={hover === null || hover === i ? 1 : 0.55}
            />
          );
        })}
        {data.map((d, i) =>
          i % labelEvery === (data.length - 1) % labelEvery ? (
            <text key={d.label} x={x(i)} y={height - 6} fontSize="11" textAnchor="middle" fill="var(--muted)">
              {d.label}
            </text>
          ) : null,
        )}
      </svg>
      {hover !== null && a && (
        <Tooltip x={x(hover)} width={width}>
          <div className="font-medium">{a.label}</div>
          <div className="tabular">
            {fmtNum(a.value, digits)}
            {unit}
          </div>
          {a.details?.map((t) => (
            <div key={t} className="tabular text-muted">
              {t}
            </div>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

// ───────────────────────── 折線圖 ─────────────────────────

export type LineSeries = { name: string; color: string; values: (number | null)[] };
export type RefLine = { value: number; label: string };

export function LineChart({
  labels,
  series,
  refLines = [],
  height = 200,
  unit = "",
  digits = 2,
  ariaLabel,
}: {
  labels: string[];
  series: LineSeries[];
  refLines?: RefLine[];
  height?: number;
  unit?: string;
  digits?: number;
  ariaLabel: string;
}) {
  const { ref, width } = useWidth();
  const n = labels.length;
  const { hover, setHover, onKey } = useHover(n);
  const all = [...series.flatMap((s) => s.values), ...refLines.map((r) => r.value)].filter(
    (v): v is number => v !== null,
  );
  if (!all.length || n < 2) return <p className="text-sm text-muted">無資料</p>;

  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const pad = (rawMax - rawMin) * 0.08 || Math.abs(rawMax) * 0.05 || 1;
  const lo = rawMin - pad;
  const hi = rawMax + pad;
  const ticks = niceTicks(lo, hi);
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / (n - 1)) * innerW;
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * innerH;
  const path = (values: (number | null)[]) => {
    let d = "";
    let pen = false;
    values.forEach((v, i) => {
      if (v === null) return void (pen = false);
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const labelCount = Math.max(2, Math.floor(innerW / 80));
  const labelIdx = new Set(Array.from({ length: labelCount }, (_, k) => Math.round((k * (n - 1)) / (labelCount - 1))));
  const active = hover ?? n - 1;

  return (
    <div className="space-y-1.5">
      {(series.length > 1 || hover !== null) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="tabular text-muted">{labels[active]}</span>
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <svg width="16" height="6" aria-hidden>
                <line x1="0" y1="3" x2="16" y2="3" stroke={s.color} strokeWidth="2" />
              </svg>
              <span className="text-muted">{s.name}</span>
              <span className="tabular">
                {fmtNum(s.values[active], digits)}
                {s.values[active] !== null ? unit : ""}
              </span>
            </span>
          ))}
        </div>
      )}
      <div ref={ref} className="relative">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${ariaLabel}。使用左右方向鍵逐筆檢視。`}
          tabIndex={0}
          className="block outline-none focus-visible:ring-2 focus-visible:ring-accent"
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - rect.left - PAD.left) / innerW) * (n - 1));
            setHover(Math.max(0, Math.min(n - 1, i)));
          }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKey}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={PAD.left + innerW + 6} y={y(t) + 4} fontSize="11" fill="var(--muted)" className="tabular">
                {fmtNum(t, Math.abs(hi - lo) < 10 ? 1 : 0)}
              </text>
            </g>
          ))}
          {(() => {
            // 參考線標籤太接近時錯開，避免文字重疊（由下往上排，至少間隔 13px）
            const placed = [...refLines]
              .map((r) => ({ ...r, ly: y(r.value) - 4 }))
              .sort((a, b) => b.ly - a.ly);
            for (let i = 1; i < placed.length; i++) {
              if (placed[i - 1].ly - placed[i].ly < 13) placed[i].ly = placed[i - 1].ly - 13;
            }
            return placed.map((r) => (
              <g key={`${r.label}-${r.value}`}>
                <line
                  x1={PAD.left}
                  x2={PAD.left + innerW}
                  y1={y(r.value)}
                  y2={y(r.value)}
                  stroke="var(--muted)"
                  strokeDasharray="5 4"
                />
                {r.label && (
                  <text
                    x={PAD.left + 4}
                    y={r.ly}
                    fontSize="11"
                    fill="var(--muted)"
                    stroke="var(--surface)"
                    strokeWidth="3"
                    paintOrder="stroke"
                    className="tabular"
                  >
                    {r.label} {fmtNum(r.value, digits)}
                  </text>
                )}
              </g>
            ));
          })()}
          {series.map((s) => (
            <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
          ))}
          {[...labelIdx].map((i) => (
            <text
              key={i}
              x={x(i)}
              y={height - 6}
              fontSize="11"
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              fill="var(--muted)"
            >
              {labels[i]}
            </text>
          ))}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--muted)" />
              {series.map((s) =>
                s.values[hover] === null ? null : (
                  <circle
                    key={s.name}
                    cx={x(hover)}
                    cy={y(s.values[hover]!)}
                    r="4"
                    fill={s.color}
                    stroke="var(--surface)"
                    strokeWidth="2"
                  />
                ),
              )}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
