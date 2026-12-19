import Link from "next/link";
import type { PickKind, PickStock, SectorPick, SectorReport, SectorStats } from "@/lib/analysis/sectors";
import { fmtNum, fmtPct, fmtPrice, trendArrow, trendClass } from "./format";
import StarButton from "./StarButton";

const KIND_NO: Record<PickKind, string> = { momentum: "01", accumulation: "02", growth: "03" };

const dm = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** 首頁：近一週族群觀察建議（三種觀點） */
export default function SectorPicks({ report }: { report: SectorReport }) {
  const m = report.market;
  return (
    <section aria-labelledby="sector-picks" className="space-y-3">
      <div className="section-head">
        <h2 id="sector-picks">
          本週觀察族群
          <span className="tabular ml-2 text-xs font-normal text-muted">
            {dm(report.from)}–{dm(report.to)}
          </span>
        </h2>
        <p className="tabular text-xs text-muted">
          個股 5 日漲幅中位數 <span className={trendClass(m.ret5)}>{fmtPct(m.ret5, 2)}</span>
          <Sep />
          上漲家數 {fmtNum(m.upShare, 0)}%
          <Sep />
          三大法人{m.instNetYi >= 0 ? "買超" : "賣超"} {fmtNum(Math.abs(m.instNetYi), 0)} 億
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        {report.picks.map((p) => (
          <PickCard key={p.kind} pick={p} market={m} />
        ))}
      </div>

      <details className="group border border-border bg-surface">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm text-muted hover:text-foreground">
          全部 {report.ranking.length} 個族群評分
          <Chevron />
        </summary>
        <RankingTable rows={report.ranking} />
      </details>

      <p className="text-[11px] leading-relaxed text-muted">
        分數為各指標在所有族群間的相對排名（0–100），依規則計算、每 30 分鐘更新；新聞多空僅以標題關鍵字粗略判斷。僅供研究參考，不構成投資建議。
      </p>
    </section>
  );
}

function Sep() {
  return <span aria-hidden className="mx-2 inline-block h-2.5 w-px translate-y-px bg-border-strong" />;
}

function Chevron() {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
    </svg>
  );
}

/** 推薦原因摘要：每個面向一句關鍵數字（首頁介紹頁也使用） */
export function summaryReasons(s: SectorStats, m: SectorReport["market"], news: SectorPick["news"]) {
  const items: { dimension: string; text: string }[] = [
    { dimension: "技術面", text: `近 5 日 ${fmtPct(s.ret5, 1)}（大盤 ${fmtPct(m.ret5, 1)}）` },
    { dimension: "籌碼面", text: `法人${s.instNetYi >= 0 ? "買超" : "賣超"} ${fmtNum(Math.abs(s.instNetYi), 0)} 億` },
    {
      dimension: "基本面",
      text: s.revYoy !== null ? `營收年增 ${fmtPct(s.revYoy, 0)}・本益比 ${fmtNum(s.pe, 1)} 倍` : "月營收資料不足",
    },
  ];
  if (news && news.count > 0) {
    items.push({ dimension: "新聞面", text: `偏多 ${news.positive} 則・偏空 ${news.negative} 則` });
  }
  return items;
}

const SUMMARY_CAUTIONS = 2;

/** 風險區塊：左側細線＋標籤，取代警告圖示 */
function RiskBlock({ items, more }: { items: string[]; more?: number }) {
  return (
    <div className="border-l-2 border-warn pl-3 text-xs leading-relaxed">
      <p className="mb-0.5 font-medium text-warn">風險</p>
      <ul className="space-y-0.5 text-foreground/80">
        {items.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {more !== undefined && more > 0 && <p className="mt-0.5 text-muted">另有 {more} 項，見詳細分析</p>}
    </div>
  );
}

function PickCard({ pick: p, market }: { pick: SectorPick; market: SectorReport["market"] }) {
  const s = p.stats;
  return (
    <article className="flex flex-col border border-border bg-surface">
      {/* 摘要：綜合分數 */}
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="tabular text-[11px] tracking-wide text-muted">
            {KIND_NO[p.kind]}　{p.title}
          </p>
          <h3 className="mt-0.5 text-lg font-semibold">{s.industry}</h3>
        </div>
        <div className="tabular shrink-0 text-right">
          <p className="text-2xl font-semibold leading-none">{p.score}</p>
          <p className="mt-1 text-[10px] text-muted">綜合分數</p>
        </div>
      </header>

      <div className="flex flex-col gap-4 px-4 py-3">
        {/* 摘要：推薦原因 */}
        <dl className="tabular grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {summaryReasons(s, market, p.news).map((r) => (
            <div key={r.dimension} className="contents">
              <dt className="text-xs leading-5 text-muted">{r.dimension}</dt>
              <dd>{r.text}</dd>
            </div>
          ))}
        </dl>

        {/* 摘要：風險 */}
        {p.cautions.length > 0 && (
          <RiskBlock items={p.cautions.slice(0, SUMMARY_CAUTIONS)} more={p.cautions.length - SUMMARY_CAUTIONS} />
        )}

        {/* 摘要：推薦個股 */}
        {p.stocks.length > 0 && (
          <div>
            <p className="th mb-1 flex justify-between">
              <span>推薦個股</span>
              <span>收盤　5 日漲跌</span>
            </p>
            <ol className="divide-y divide-border border-y border-border">
              {p.stocks.map((st) => (
                <li key={st.code} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <StarButton code={st.code} name={st.name} />
                    <Link href={`/stock/${st.code}`} className="truncate hover:text-accent hover:underline">
                      <span className="tabular font-medium">{st.code}</span> {st.name}
                    </Link>
                    {st.risks.length > 0 && (
                      <span
                        className="shrink-0 rounded-sm border border-warn/40 px-1 text-[10px] leading-4 text-warn"
                        title={st.risks.join("；")}
                      >
                        風險<span className="sr-only">：{st.risks.join("；")}</span>
                      </span>
                    )}
                  </span>
                  <span className="tabular flex shrink-0 items-center gap-3">
                    <span>{fmtPrice(st.close)}</span>
                    <span className={`w-14 text-right text-xs ${trendClass(st.ret5)}`}>{fmtPct(st.ret5, 1)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      {/* 詳細分析：點開才顯示 */}
      <details className="group mt-auto border-t border-border">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2 text-xs text-accent hover:bg-surface-2">
          <span className="group-open:hidden">詳細分析</span>
          <span className="hidden group-open:inline">收起</span>
          <Chevron />
        </summary>
        <div className="space-y-4 border-t border-border px-4 py-4">
          <p className="text-xs leading-relaxed text-muted">{p.tagline}</p>

          <dl className="grid grid-cols-4 gap-3">
            <Meter label="技術面" value={s.scores.tech} />
            <Meter label="籌碼面" value={s.scores.chips} />
            <Meter label="基本面" value={s.scores.fund} />
            <Meter label="新聞面" value={s.scores.news} />
          </dl>

          <dl className="space-y-2 text-sm leading-relaxed">
            {p.reasons.map((r) => (
              <div key={r.dimension}>
                <dt className="text-xs text-muted">{r.dimension}</dt>
                <dd>{r.text}</dd>
              </div>
            ))}
          </dl>

          {p.cautions.length > 0 && <RiskBlock items={p.cautions} />}

          {p.stocks.length > 0 && (
            <div>
              <h4 className="th mb-2">
                個股推薦原因<span className="ml-1">（從 {s.members} 檔中挑選）</span>
              </h4>
              <ol className="space-y-3">
                {p.stocks.map((st, i) => (
                  <StockPick key={st.code} stock={st} rank={i + 1} />
                ))}
              </ol>
            </div>
          )}

          {p.news && p.news.headlines.length > 0 && (
            <div>
              <h4 className="th mb-1">族群新聞</h4>
              <ul className="space-y-1 text-sm">
                {p.news.headlines.slice(0, 3).map((n) => (
                  <li key={n.link} className="truncate">
                    <a href={n.link} target="_blank" rel="noopener noreferrer" className="hover:text-accent hover:underline" title={n.title}>
                      {n.title}
                    </a>
                    <span className="ml-1 text-xs text-muted">{n.source}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </article>
  );
}

function Meter({ label, value }: { label: string; value: number | null }) {
  return (
    <div>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="tabular text-base font-semibold">{value ?? "—"}</dd>
      <div className="mt-1 h-0.5 w-full bg-border" aria-hidden>
        <div className="h-full bg-accent" style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}

function RankingTable({ rows }: { rows: SectorStats[] }) {
  return (
    <div className="relative overflow-x-auto border-t border-border">
      <table className="tabular w-full min-w-[900px] text-sm">
        <thead className="th bg-surface-2">
          <tr>
            {["族群", "檔數", "近5日漲幅", "上漲比例", "法人買賣超", "占成交值", "月營收年增", "本益比", "技術", "籌碼", "基本", "評價"].map((h, i) => (
              <th key={h} className={`px-3 py-2 font-normal ${i === 0 ? "text-left" : "text-right"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((s) => (
            <tr key={s.industry} className="hover:bg-surface-2">
              <td className="px-3 py-1.5">{s.industry}</td>
              <td className="px-3 py-1.5 text-right">{s.members}</td>
              <td className={`px-3 py-1.5 text-right ${trendClass(s.ret5)}`}>
                <span aria-hidden className="mr-0.5 text-[9px]">{trendArrow(s.ret5)}</span>
                {fmtPct(s.ret5, 2)}
              </td>
              <td className="px-3 py-1.5 text-right">{fmtNum(s.upShare, 0)}%</td>
              <td className={`px-3 py-1.5 text-right ${trendClass(s.instNetYi)}`}>
                {s.instNetYi > 0 ? "+" : ""}
                {fmtNum(s.instNetYi, 1)} 億
              </td>
              <td className="px-3 py-1.5 text-right">{fmtPct(s.instRatio, 1)}</td>
              <td className="px-3 py-1.5 text-right">{fmtPct(s.revYoy, 1)}</td>
              <td className="px-3 py-1.5 text-right">{fmtNum(s.pe, 1)}</td>
              {[s.scores.tech, s.scores.chips, s.scores.fund, s.scores.value].map((v, i) => (
                <td key={i} className={`px-3 py-1.5 text-right ${v >= 70 ? "font-semibold" : v < 30 ? "text-muted" : ""}`}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StockPick({ stock: st, rank }: { stock: PickStock; rank: number }) {
  return (
    <li className="border border-border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="tabular text-xs text-muted">{String(rank).padStart(2, "0")}</span>
          <Link href={`/stock/${st.code}`} className="font-semibold hover:text-accent hover:underline">
            <span className="tabular">{st.code}</span> {st.name}
          </Link>
          {st.market === "上櫃" && <span className="rounded-sm border border-border px-1 text-[10px] text-muted">櫃</span>}
          <StarButton code={st.code} name={st.name} />
        </div>
        <div className="tabular shrink-0 text-right text-sm">
          {fmtPrice(st.close)}{" "}
          <span className={trendClass(st.ret5)}>{fmtPct(st.ret5, 1)}</span>
          <div className="text-[10px] text-muted">5 日漲跌・推薦分數 {st.score}</div>
        </div>
      </div>

      <dl className="mt-2 space-y-1.5 text-[13px] leading-relaxed">
        {st.reasons.map((r) => (
          <div key={r.dimension}>
            <dt className="text-[11px] text-muted">{r.dimension}</dt>
            <dd>
              {r.dimension === "新聞面" && st.news?.top ? (
                <>
                  近 7 天個股新聞 {st.news.count} 則（偏多 {st.news.positive}、偏空 {st.news.negative}），例如
                  <a href={st.news.top.link} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                    「{st.news.top.title}」
                  </a>
                </>
              ) : (
                r.text
              )}
            </dd>
          </div>
        ))}
      </dl>

      {st.risks.length > 0 && (
        <div className="mt-2">
          <RiskBlock items={st.risks} />
        </div>
      )}
      <p className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-2 text-xs text-muted">
        <span>觀察買點：{st.watchPrice}</span>
        <Link href={`/stock/${st.code}#entry`} className="text-accent hover:underline">
          完整進出場價評估
        </Link>
      </p>
    </li>
  );
}
