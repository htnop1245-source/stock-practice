/** Landing page 右側的產品畫面示意（靜態範例數據，非真實行情） */
const METERS = [
  ["基本面", 68],
  ["技術面", 75],
  ["籌碼面", 71],
  ["新聞面", 60],
] as const;

const LADDER = [
  { label: "便宜價", price: "512", note: "本益比 14 倍" },
  { label: "合理價", price: "586", note: "本益比 16 倍" },
  { label: "昂貴價", price: "659", note: "本益比 18 倍" },
];

export default function ProductPreview() {
  return (
    <div className="relative">
      <div className="absolute -inset-px rounded-md bg-gradient-to-b from-white/20 to-white/0" aria-hidden />
      <figure className="relative overflow-hidden rounded-md border border-white/10 bg-surface text-foreground shadow-2xl shadow-black/40">
        <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-2">
          <span className="flex gap-1.5" aria-hidden>
            <span className="h-2 w-2 rounded-full bg-border-strong" />
            <span className="h-2 w-2 rounded-full bg-border-strong" />
            <span className="h-2 w-2 rounded-full bg-border-strong" />
          </span>
          <figcaption className="text-[10px] tracking-wide text-muted">介面示意・範例數據</figcaption>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] text-muted">範例個股・半導體業</p>
              <p className="tabular mt-0.5 text-2xl font-semibold">
                548.00 <span className="text-sm font-normal text-up">▲ 1.85%</span>
              </p>
            </div>
            <div className="text-right">
              <p className="tabular text-3xl font-semibold leading-none">72</p>
              <p className="mt-1 text-[10px] text-up">綜合評分・偏多</p>
            </div>
          </div>

          <dl className="grid grid-cols-4 gap-3 border-y border-border py-3">
            {METERS.map(([label, v]) => (
              <div key={label}>
                <dt className="text-[10px] text-muted">{label}</dt>
                <dd className="tabular text-sm font-semibold">{v}</dd>
                <div className="mt-1 h-0.5 bg-border" aria-hidden>
                  <div className="h-full bg-accent" style={{ width: `${v}%` }} />
                </div>
              </div>
            ))}
          </dl>

          <div>
            <p className="mb-2 text-[11px] font-medium text-muted">參考進場價</p>
            <ul className="divide-y divide-border border-y border-border text-sm">
              {LADDER.map((r, i) => (
                <li key={r.label} className="flex items-center justify-between py-1.5">
                  <span className="flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-down" : i === 1 ? "bg-accent" : "bg-up"}`} aria-hidden />
                    {r.label}
                    <span className="text-[11px] text-muted">{r.note}</span>
                  </span>
                  <span className="tabular font-medium">{r.price}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-muted">現價位於合理價下方 6.5%，可分批觀察。</p>
          </div>
        </div>
      </figure>
    </div>
  );
}
