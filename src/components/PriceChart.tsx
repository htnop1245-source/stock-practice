"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChartPoint } from "@/lib/analysis/types";
import { fmtNum, fmtPrice } from "./format";

type Indicator = "kd" | "rsi" | "macd";

const RIGHT = 60; // 右側 y 軸刻度寬度
const LEFT = 8;
const PRICE_H = 300;
const VOL_H = 84;
const IND_H = 120;
const GAP = 14;
const AXIS_H = 22;

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 1) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e4) return `${fmtNum(n / 1e4, 1)}萬`;
  return fmtNum(n, a < 10 ? 2 : 0);
}

function linePath(values: (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

export default function PriceChart({ data }: { data: ChartPoint[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  const [indicator, setIndicator] = useState<Indicator>("kd");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = data.length;
  const innerW = width - LEFT - RIGHT;
  const step = innerW / n;
  const x = (i: number) => LEFT + step * (i + 0.5);
  const candleW = Math.max(1, Math.min(10, step * 0.62));

  const priceTop = 0;
  const volTop = PRICE_H + GAP;
  const indTop = volTop + VOL_H + GAP;
  const totalH = indTop + IND_H + AXIS_H;

  const scales = useMemo(() => {
    const lows = data.flatMap((p) => [p.low, p.bbLower ?? p.low]);
    const highs = data.flatMap((p) => [p.high, p.bbUpper ?? p.high]);
    const pMin = Math.min(...lows);
    const pMax = Math.max(...highs);
    const pad = (pMax - pMin) * 0.04;
    const volMax = Math.max(...data.map((p) => p.volume), 1);
    const macdAbs = Math.max(
      ...data.flatMap((p) => [p.dif, p.signal, p.hist].filter((v): v is number => v !== null).map(Math.abs)),
      1e-6,
    );
    return { pMin: pMin - pad, pMax: pMax + pad, volMax, macdAbs: macdAbs * 1.1 };
  }, [data]);

  const yPrice = (v: number) => priceTop + 8 + ((scales.pMax - v) / (scales.pMax - scales.pMin)) * (PRICE_H - 16);
  const yVol = (v: number) => volTop + VOL_H - (v / scales.volMax) * (VOL_H - 4);
  const yInd = (v: number, min: number, max: number) => indTop + 6 + ((max - v) / (max - min)) * (IND_H - 12);
  const yMacd = (v: number) => yInd(v, -scales.macdAbs, scales.macdAbs);

  const active = hover ?? n - 1;
  const p = data[active];
  const prev = data[active - 1];
  const change = prev ? p.close - prev.close : 0;

  // 月份分界的日期刻度
  const monthTicks = data
    .map((d, i) => ({ i, ym: d.date.slice(0, 7) }))
    .filter((d, i, arr) => i > 0 && d.ym !== arr[i - 1].ym)
    // 螢幕窄時只顯示部分月份，避免標籤重疊（每個標籤約需 56px）
    .filter((_, k, arr) => k % Math.max(1, Math.ceil((56 * arr.length) / Math.max(1, innerW))) === 0);

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round((px - LEFT) / step - 0.5);
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") setHover(Math.max(0, active - 1));
    else if (e.key === "ArrowRight") setHover(Math.min(n - 1, active + 1));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  };

  const priceTicks = niceTicks(scales.pMin, scales.pMax, 5);
  const upColor = "var(--up)";
  const downColor = "var(--down)";
  const colorOf = (d: ChartPoint) => (d.close >= d.open ? upColor : downColor);

  const legendItem = (color: string, label: string, value: string, dashed = false) => (
    <span className="inline-flex items-center gap-1.5">
      <svg width="16" height="6" aria-hidden>
        <line x1="0" y1="3" x2="16" y2="3" stroke={color} strokeWidth="2" strokeDasharray={dashed ? "3 2" : undefined} />
      </svg>
      <span className="text-muted">{label}</span>
      <span className="tabular">{value}</span>
    </span>
  );

  return (
    <div className="space-y-2">
      {/* 數值圖例（同時是 hover 讀值區） */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" aria-live="polite">
        <span className="font-medium tabular">{p.date}</span>
        <span className="tabular">
          開 {fmtPrice(p.open)} 高 {fmtPrice(p.high)} 低 {fmtPrice(p.low)} 收{" "}
          <span className={change > 0 ? "text-up" : change < 0 ? "text-down" : ""}>
            {fmtPrice(p.close)}
            {change !== 0 && ` (${change > 0 ? "▲" : "▼"}${fmtNum(Math.abs(change))})`}
          </span>
        </span>
        <span className="tabular text-muted">量 {fmtNum(p.volume, 0)} 張</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {legendItem("var(--series-1)", "MA5", fmtPrice(p.ma5))}
        {legendItem("var(--series-2)", "MA20", fmtPrice(p.ma20))}
        {legendItem("var(--series-3)", "MA60", fmtPrice(p.ma60))}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: "var(--band)" }} aria-hidden />
          <span className="text-muted">布林通道</span>
          <span className="tabular">
            {fmtPrice(p.bbLower)} ~ {fmtPrice(p.bbUpper)}
          </span>
        </span>
      </div>

      <div ref={wrapRef} className="relative">
        <svg
          width={width}
          height={totalH}
          className="block touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-accent"
          role="img"
          aria-label={`近 ${n} 個交易日 K 線圖、成交量與技術指標。使用左右方向鍵逐日檢視數值。`}
          tabIndex={0}
          onPointerMove={onPointer}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKey}
        >
          {/* 價格區格線 */}
          {priceTicks.map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={LEFT + innerW} y1={yPrice(t)} y2={yPrice(t)} stroke="var(--grid)" />
              <text x={LEFT + innerW + 6} y={yPrice(t) + 4} fontSize="11" fill="var(--muted)" className="tabular">
                {fmtNum(t, t < 100 ? 2 : 0)}
              </text>
            </g>
          ))}

          {/* 布林通道 */}
          <path
            d={(() => {
              const pts = data.map((d, i) => (d.bbUpper !== null ? [x(i), yPrice(d.bbUpper)] : null));
              const lows = data.map((d, i) => (d.bbLower !== null ? [x(i), yPrice(d.bbLower)] : null));
              const up = pts.filter(Boolean) as number[][];
              const lo = (lows.filter(Boolean) as number[][]).reverse();
              if (!up.length) return "";
              return `M${up.map((q) => q.join(",")).join("L")}L${lo.map((q) => q.join(",")).join("L")}Z`;
            })()}
            fill="var(--band)"
          />

          {/* K 線 */}
          {data.map((d, i) => {
            const c = colorOf(d);
            const top = yPrice(Math.max(d.open, d.close));
            const bottom = yPrice(Math.min(d.open, d.close));
            return (
              <g key={d.date}>
                <line x1={x(i)} x2={x(i)} y1={yPrice(d.high)} y2={yPrice(d.low)} stroke={c} strokeWidth="1" />
                <rect
                  x={x(i) - candleW / 2}
                  y={top}
                  width={candleW}
                  height={Math.max(1, bottom - top)}
                  fill={c}
                  rx={candleW > 4 ? 1 : 0}
                />
              </g>
            );
          })}

          {/* 均線 */}
          <path d={linePath(data.map((d) => d.ma5), x, yPrice)} fill="none" stroke="var(--series-1)" strokeWidth="1.5" />
          <path d={linePath(data.map((d) => d.ma20), x, yPrice)} fill="none" stroke="var(--series-2)" strokeWidth="2" />
          <path d={linePath(data.map((d) => d.ma60), x, yPrice)} fill="none" stroke="var(--series-3)" strokeWidth="2" />

          {/* 成交量 */}
          <text x={LEFT + innerW + 6} y={volTop + 10} fontSize="11" fill="var(--muted)">
            {compact(scales.volMax)}
          </text>
          <line x1={LEFT} x2={LEFT + innerW} y1={volTop + VOL_H} y2={volTop + VOL_H} stroke="var(--grid)" />
          {data.map((d, i) => (
            <rect
              key={d.date}
              x={x(i) - candleW / 2}
              y={yVol(d.volume)}
              width={candleW}
              height={Math.max(0, volTop + VOL_H - yVol(d.volume))}
              fill={colorOf(d)}
              opacity="0.55"
            />
          ))}
          <text x={LEFT + 2} y={volTop + 10} fontSize="11" fill="var(--muted)">
            成交量（張）
          </text>

          {/* 指標區 */}
          {indicator === "kd" && (
            <g>
              {[20, 50, 80].map((t) => (
                <g key={t}>
                  <line
                    x1={LEFT}
                    x2={LEFT + innerW}
                    y1={yInd(t, 0, 100)}
                    y2={yInd(t, 0, 100)}
                    stroke="var(--grid)"
                    strokeDasharray={t === 50 ? undefined : "4 3"}
                  />
                  <text x={LEFT + innerW + 6} y={yInd(t, 0, 100) + 4} fontSize="11" fill="var(--muted)">
                    {t}
                  </text>
                </g>
              ))}
              <path d={linePath(data.map((d) => d.k), x, (v) => yInd(v, 0, 100))} fill="none" stroke="var(--series-1)" strokeWidth="2" />
              <path d={linePath(data.map((d) => d.d), x, (v) => yInd(v, 0, 100))} fill="none" stroke="var(--series-2)" strokeWidth="2" />
            </g>
          )}
          {indicator === "rsi" && (
            <g>
              {[30, 50, 70].map((t) => (
                <g key={t}>
                  <line
                    x1={LEFT}
                    x2={LEFT + innerW}
                    y1={yInd(t, 0, 100)}
                    y2={yInd(t, 0, 100)}
                    stroke="var(--grid)"
                    strokeDasharray={t === 50 ? undefined : "4 3"}
                  />
                  <text x={LEFT + innerW + 6} y={yInd(t, 0, 100) + 4} fontSize="11" fill="var(--muted)">
                    {t}
                  </text>
                </g>
              ))}
              <path d={linePath(data.map((d) => d.rsi), x, (v) => yInd(v, 0, 100))} fill="none" stroke="var(--series-3)" strokeWidth="2" />
            </g>
          )}
          {indicator === "macd" && (
            <g>
              <line x1={LEFT} x2={LEFT + innerW} y1={yMacd(0)} y2={yMacd(0)} stroke="var(--grid)" />
              <text x={LEFT + innerW + 6} y={yMacd(0) + 4} fontSize="11" fill="var(--muted)">
                0
              </text>
              {data.map((d, i) =>
                d.hist === null ? null : (
                  <rect
                    key={d.date}
                    x={x(i) - candleW / 2}
                    y={Math.min(yMacd(0), yMacd(d.hist))}
                    width={candleW}
                    height={Math.max(1, Math.abs(yMacd(d.hist) - yMacd(0)))}
                    fill={d.hist >= 0 ? upColor : downColor}
                    opacity="0.55"
                  />
                ),
              )}
              <path d={linePath(data.map((d) => d.dif), x, yMacd)} fill="none" stroke="var(--series-1)" strokeWidth="2" />
              <path d={linePath(data.map((d) => d.signal), x, yMacd)} fill="none" stroke="var(--series-2)" strokeWidth="2" />
            </g>
          )}

          {/* 日期軸 */}
          {monthTicks.map(({ i, ym }) => (
            <g key={ym}>
              <line x1={x(i)} x2={x(i)} y1={0} y2={indTop + IND_H} stroke="var(--grid)" strokeDasharray="2 4" />
              <text x={x(i)} y={indTop + IND_H + 15} fontSize="11" textAnchor="middle" fill="var(--muted)">
                {ym.replace("-", "/")}
              </text>
            </g>
          ))}

          {/* 十字線 */}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={indTop + IND_H} stroke="var(--muted)" strokeWidth="1" />
              <line x1={LEFT} x2={LEFT + innerW} y1={yPrice(p.close)} y2={yPrice(p.close)} stroke="var(--muted)" strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={yPrice(p.close)} r="4" fill={colorOf(p)} stroke="var(--surface)" strokeWidth="2" />
            </g>
          )}
        </svg>
      </div>

      {/* 指標切換與數值 */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="inline-flex rounded-lg border border-border p-0.5" role="tablist" aria-label="技術指標">
          {(
            [
              ["kd", "KD"],
              ["rsi", "RSI"],
              ["macd", "MACD"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={indicator === key}
              onClick={() => setIndicator(key)}
              className={`rounded-md px-3 py-1 ${indicator === key ? "bg-accent text-white" : "text-muted hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {indicator === "kd" && (
          <>
            {legendItem("var(--series-1)", "K", fmtNum(p.k, 1))}
            {legendItem("var(--series-2)", "D", fmtNum(p.d, 1))}
          </>
        )}
        {indicator === "rsi" && legendItem("var(--series-3)", "RSI(14)", fmtNum(p.rsi, 1))}
        {indicator === "macd" && (
          <>
            {legendItem("var(--series-1)", "DIF", fmtNum(p.dif, 2))}
            {legendItem("var(--series-2)", "MACD", fmtNum(p.signal, 2))}
            <span className="text-muted">
              柱狀體 <span className="tabular text-foreground">{fmtNum(p.hist, 2)}</span>
            </span>
          </>
        )}
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer text-muted hover:text-foreground">顯示近 20 日資料表</summary>
        <div className="relative mt-2 overflow-x-auto">
          <table className="tabular w-full min-w-[640px]">
            <thead className="text-muted">
              <tr className="border-b border-border">
                {["日期", "開", "高", "低", "收", "量(張)", "MA5", "MA20", "MA60", "K", "D", "RSI"].map((h) => (
                  <th key={h} scope="col" className="px-2 py-1 text-right font-medium first:text-left">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data
                .slice(-20)
                .reverse()
                .map((d) => (
                  <tr key={d.date} className="border-b border-border last:border-0">
                    <td className="px-2 py-1">{d.date}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.open)}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.high)}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.low)}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.close)}</td>
                    <td className="px-2 py-1 text-right">{fmtNum(d.volume, 0)}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.ma5)}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.ma20)}</td>
                    <td className="px-2 py-1 text-right">{fmtPrice(d.ma60)}</td>
                    <td className="px-2 py-1 text-right">{fmtNum(d.k, 1)}</td>
                    <td className="px-2 py-1 text-right">{fmtNum(d.d, 1)}</td>
                    <td className="px-2 py-1 text-right">{fmtNum(d.rsi, 1)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
