// 解析證交所 / 公開資訊觀測站 / 集保資料常見格式的小工具

/** "1,234.50" / "+35.00" / " 0.00" / "--" / "" → number | null */
export function num(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/[,\s+]/g, "").replace(/<[^>]*>/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === "--" || cleaned === "---") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** 民國日期 "1151217" 或 "115/12/17" → "2026-12-17" */
export function rocToIso(value: string): string {
  const s = value.trim();
  let y: number, m: string, d: string;
  if (s.includes("/")) {
    const [yy, mm, dd] = s.split("/");
    y = Number(yy);
    m = mm;
    d = dd;
  } else {
    y = Number(s.slice(0, s.length - 4));
    m = s.slice(-4, -2);
    d = s.slice(-2);
  }
  return `${y + 1911}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** 民國年月 "11511" → "2026-11" */
export function rocYmToIso(value: string): string {
  const s = value.trim();
  return `${Number(s.slice(0, s.length - 2)) + 1911}-${s.slice(-2)}`;
}

/** 依序找第一個有數值的欄位（不同產業財報欄位名稱略有不同） */
export function pick(row: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const v = num(row[key]);
    if (v !== null) return v;
  }
  return null;
}

/** 依關鍵字找第一個有數值的欄位 */
export function pickByIncludes(row: Record<string, unknown>, fragments: string[]): number | null {
  for (const fragment of fragments) {
    for (const key of Object.keys(row)) {
      if (key.includes(fragment)) {
        const v = num(row[key]);
        if (v !== null) return v;
      }
    }
  }
  return null;
}

/** 台北時間的今天，回傳 { y, m, d, iso: "2026-12-18", compact: "20261218" } */
export function taipeiToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const y = Number(get("year"));
  const m = Number(get("month"));
  const d = Number(get("day"));
  const iso = `${get("year")}-${get("month")}-${get("day")}`;
  return { y, m, d, iso, compact: iso.replaceAll("-", "") };
}

export const isoToCompact = (iso: string) => iso.replaceAll("-", "");
