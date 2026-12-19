import Link from "next/link";
import type { PickKind, PickStock, SectorPick, SectorReport, SectorStats } from "@/lib/analysis/sectors";
import { fmtNum, fmtPct, fmtPrice, trendArrow, trendClass } from "./format";
import StarButton from "./StarButton";

const KIND_STYLE: Record<PickKind, { no: string; ring: string }> = {
  momentum: { no: "1", ring: "border-t-up" },
  accumulation: { no: "2", ring: "border-t-accent" },
  growth: { no: "3", ring: "border-t-warn" },
};

const dm = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** 首頁：近一週族群觀察建議（三種觀點） */
export default function SectorPicks({ report }: { report: SectorReport }) {
  const m = report.market;
  return (
    <section aria-labelledby="sector-picks" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="sector-picks" className="text-lg font-semibold">
            本週觀察族群
          </h2>
          <p className="text-xs text-muted">
            {dm(report.from)}–{dm(report.to)}・從三種角度各挑一個值得觀察買進的族群
          </p>
        </div>
        <p className="tabular text-xs text-muted">
          大盤個股近 5 日漲幅中位數 <span className={trendClass(m.ret5)}>{fmtPct(m.ret5, 2)}</span> · 上漲家數{" "}
          {fmtNum(m.upShare, 0)}% · 三大法人{m.instNetYi >= 0 ? "買超" : "賣超"} {fmtNum(Math.abs(m.instNetYi), 0)} 億
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        {report.picks.map((p) => (
          <PickCard key={p.kind} pick={p} market={m} />
        ))}
      </div>

      <details className="rounded-xl border border-border bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-sm text-muted hover:text-foreground">
          查看全部 {report.ranking.length} 個族群的評分
        </summary>
        <RankingTable rows={report.ranking} />
      </details>

      <p className="text-xs text-muted">
        分數為各指標在所有族群間的相對排名（0–100），依規則計算、每 30 分鐘更新；新聞多空僅以標題關鍵字粗略判斷。僅供研究參考，不構成投資建議。
      </p>
    </section>
  );
}

/** 推薦原因摘要：每個面向一句關鍵數字 */
function summaryReasons(s: SectorStats, m: SectorReport["market"], news: SectorPick["news"]) {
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

function PickCard({ pick: p, market }: { pick: SectorPick; market: SectorReport["market"] }) {
  const s = p.stats;
  const style = KIND_STYLE[p.kind];
  const moreCautions = p.cautions.length - SUMMARY_CAUTIONS;
  return (
    <article className={`flex flex-col gap-3 rounded-xl border border-t-4 border-border bg-surface p-4 ${style.ring}`}>
      {/* 摘要：綜合分數 */}
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted">
            觀點 {style.no}・{p.title}
          </p>
          <h3 className="mt-0.5 text-xl font-semibold">{s.industry}</h3>
        </div>
        <div className="shrink-0 text-right">
          <div className="tabular text-2xl font-semibold">{p.score}</div>
          <div className="text-[10px] text-muted">綜合分數</div>
        </div>
      </header>

      {/* 摘要：推薦原因 */}
      <div>
        <h4 className="mb-1 text-xs font-medium text-muted">推薦原因</h4>
        <ul className="tabular space-y-1 text-sm">
          {summaryReasons(s, market, p.news).map((r) => (
            <li key={r.dimension} className="flex items-baseline gap-2">
              <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">{r.dimension}</span>
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* 摘要：風險 */}
      {p.cautions.length > 0 && (
        <div className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
          <h4 className="sr-only">風險</h4>
          <ul className="space-y-0.5">
            {p.cautions.slice(0, SUMMARY_CAUTIONS).map((c) => (
              <li key={c}>
                <span aria-hidden>⚠ </span>
                {c}
              </li>
            ))}
          </ul>
          {moreCautions > 0 && <p className="mt-0.5 opacity-80">另有 {moreCautions} 項，見詳細分析</p>}
        </div>
      )}

      {/* 摘要：推薦個股（一檔一行） */}
      {p.stocks.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-medium text-muted">推薦個股</h4>
          <ol className="divide-y divide-border rounded-lg border border-border">
            {p.stocks.map((st) => (
              <li key={st.code} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Link href={`/stock/${st.code}`} className="truncate font-medium hover:text-accent hover:underline">
                    {st.code} {st.name}
                  </Link>
                  {st.risks.length > 0 && (
                    <span className="shrink-0 text-xs text-warn" title={st.risks.join("；")}>
                      ⚠<span className="sr-only">風險：{st.risks.join("；")}</span>
                    </span>
                  )}
                </span>
                <span className="tabular flex shrink-0 items-center gap-2">
                  <span>{fmtPrice(st.close)}</span>
                  <span className={`w-14 text-right text-xs ${trendClass(st.ret5)}`}>{fmtPct(st.ret5, 1)}</span>
                  <StarButton code={st.code} name={st.name} />
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-1 text-[10px] text-muted">漲跌幅為近 5 日</p>
        </div>
      )}

      {/* 詳細分析：點開才顯示 */}
      <details className="group mt-auto border-t border-border pt-2">
        <summary className="cursor-pointer list-none text-sm text-accent hover:underline">
          <span className="group-open:hidden">查看詳細分析 ▾</span>
          <span className="hidden group-open:inline">收起詳細分析 ▴</span>
        </summary>
        <div className="mt-3 space-y-4">
          <p className="text-xs leading-relaxed text-muted">{p.tagline}</p>

          <dl className="grid grid-cols-4 gap-2 text-center">
            <Meter label="技術面" value={s.scores.tech} />
            <Meter label="籌碼面" value={s.scores.chips} />
            <Meter label="基本面" value={s.scores.fund} />
            <Meter label="新聞面" value={s.scores.news} />
          </dl>

          <ul className="space-y-2 text-sm">
            {p.reasons.map((r) => (
              <li key={r.dimension} className="leading-relaxed">
                <span className="mr-1.5 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-muted">{r.dimension}</span>
                {r.text}
              </li>
            ))}
          </ul>

          {p.cautions.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
              {p.cautions.map((c) => (
                <li key={c}>
                  <span aria-hidden>⚠ </span>
                  <span className="sr-only">注意：</span>
                  {c}
                </li>
              ))}
            </ul>
          )}

          {p.stocks.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-semibold">
                個股推薦原因 <span className="font-normal text-xs text-muted">（從 {s.members} 檔中挑選）</span>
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
              <h4 className="mb-1 text-xs font-medium text-muted">族群新聞</h4>
              <ul className="space-y-1 text-sm">
                {p.news.headlines.slice(0, 3).map((n) => (
                  <li key={n.link} className="truncate">
                    <a href={n.link} target="_blank" rel="noopener noreferrer" className="hover:text-accent hover:underline" title={n.title}>
                      {n.title}
                    </a>
                    <span className="ml-1 text-xs text-muted">· {n.source}</span>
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
    <div className="rounded-lg bg-surface-2 px-1 py-1.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="tabular text-base font-semibold">{value ?? "—"}</dd>
      <div className="mx-auto mt-1 h-1 w-4/5 overflow-hidden rounded-full bg-border" aria-hidden>
        <div className="h-full rounded-full bg-accent" style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}

function RankingTable({ rows }: { rows: SectorStats[] }) {
  return (
    <div className="overflow-x-auto border-t border-border">
      <table className="tabular w-full min-w-[900px] text-sm">
        <thead className="bg-surface-2 text-xs text-muted">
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
            <tr key={s.industry}>
              <td className="px-3 py-1.5">{s.industry}</td>
              <td className="px-3 py-1.5 text-right">{s.members}</td>
              <td className={`px-3 py-1.5 text-right ${trendClass(s.ret5)}`}>
                {trendArrow(s.ret5)}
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
    <li className="rounded-lg border border-border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="tabular flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs text-muted">
            {rank}
          </span>
          <Link href={`/stock/${st.code}`} className="font-semibold hover:text-accent hover:underline">
            {st.code} {st.name}
          </Link>
          {st.market === "上櫃" && <span className="rounded bg-surface-2 px-1 text-[10px] text-muted">櫃</span>}
          <StarButton code={st.code} name={st.name} />
        </div>
        <div className="tabular shrink-0 text-right text-sm">
          {fmtPrice(st.close)}{" "}
          <span className={trendClass(st.ret5)}>
            {trendArrow(st.ret5)}
            {fmtPct(st.ret5, 1)}
          </span>
          <div className="text-[10px] text-muted">近 5 日 · 推薦分數 {st.score}</div>
        </div>
      </div>

      <p className="mt-2 text-xs font-medium text-muted">推薦原因</p>
      <ul className="mt-1 space-y-1 text-[13px] leading-relaxed">
        {st.reasons.map((r) => (
          <li key={r.dimension}>
            <span className="mr-1 rounded bg-surface-2 px-1 py-0.5 text-[11px] text-muted">{r.dimension}</span>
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
          </li>
        ))}
      </ul>

      {st.risks.length > 0 && (
        <p className="mt-2 text-xs text-warn">
          <span aria-hidden>⚠ </span>
          <span className="sr-only">風險：</span>
          {st.risks.join("；")}
        </p>
      )}
      <p className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-xs text-muted">
        <span>觀察買點：{st.watchPrice}</span>
        <Link href={`/stock/${st.code}#entry`} className="text-accent hover:underline">
          完整進場價評估 →
        </Link>
      </p>
    </li>
  );
}