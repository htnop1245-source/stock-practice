export function fmtNum(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("zh-TW", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function fmtPrice(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("zh-TW", { minimumFractionDigits: n < 100 ? 2 : 0, maximumFractionDigits: 2 });
}

export function fmtPct(n: number | null | undefined, digits = 1, signed = true): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = n.toLocaleString("zh-TW", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${signed && n > 0 ? "+" : ""}${s}%`;
}

export function fmtSigned(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = Math.abs(n).toLocaleString("zh-TW", { maximumFractionDigits: digits });
  return n > 0 ? `+${s}` : n < 0 ? `-${s}` : "0";
}

/** 千元 → 億元 */
export function fmtYiFromThousand(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${(n / 1e5).toLocaleString("zh-TW", { maximumFractionDigits: 1 })} 億`;
}

/** 漲跌顏色 class（台股：紅漲綠跌） */
export function trendClass(n: number | null | undefined): string {
  if (!n) return "text-foreground";
  return n > 0 ? "text-up" : "text-down";
}

export function trendArrow(n: number | null | undefined): string {
  if (!n) return "";
  return n > 0 ? "▲" : "▼";
}
