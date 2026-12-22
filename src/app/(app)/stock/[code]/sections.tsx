import { connection } from "next/server";
import {
  getChipReport,
  getEntryReport,
  getFundamentalReport,
  getNewsReport,
  getOverview,
  getTechnicalReport,
  StockNotFoundError,
} from "@/lib/analysis/report";
import type { Source, Tone } from "@/lib/analysis/types";
import { getVerdictReport } from "@/lib/analysis/verdict";
import type { ForeignReport } from "@/lib/analysis/foreign";
import { getBrokerReport } from "@/lib/analysis/brokers";
import BrokerFlow from "@/components/BrokerFlow";
import EntryLadder from "@/components/EntryLadder";
import StockAiTools from "@/components/ai/StockAiTools";
import { getSessionUser } from "@/lib/auth/session";
import { getIntegrationStatus } from "@/lib/integrations";
import NewsList, { type NewsView } from "@/components/NewsList";
import { BarChart, LineChart } from "@/components/MiniCharts";
import PriceChart from "@/components/PriceChart";
import WatchButton from "@/components/WatchButton";
import {
  fmtNum,
  fmtPct,
  fmtPrice,
  fmtSigned,
  fmtYiFromThousand,
  trendArrow,
  trendClass,
} from "@/components/format";
import { Card, ReasonList, ScoreBadge, SectionError, Stat } from "@/components/ui";

type Props = { code: Promise<string> };

async function resolve(code: Promise<string>) {
  const c = await code;
  await connection();
  return c;
}

/** 目前使用者是否已設定 AI 金鑰、通知管道 */
async function integrationFlags() {
  const user = await getSessionUser();
  if (!user) return { hasAi: false, hasNotify: false };
  try {
    const s = await getIntegrationStatus(user.id);
    return { hasAi: s.ai !== null, hasNotify: s.notify !== null };
  } catch {
    return { hasAi: false, hasNotify: false };
  }
}

function SourceTag({ source }: { source: Source }) {
  return (
    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">資料：{source}</span>
  );
}

function SubTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 mt-6 text-sm font-semibold">{children}</h3>;
}

// ───────────────────────── 標頭 ─────────────────────────

export function HeaderSkeleton() {
  return <div className="h-28 animate-pulse rounded-xl border border-border bg-surface" aria-busy="true" />;
}

export async function HeaderSection({ code }: Props) {
  const c = await resolve(code);
  let o;
  try {
    o = await getOverview(c);
  } catch (error) {
    if (error instanceof StockNotFoundError) {
      return (
        <div className="rounded-xl border border-border bg-surface p-6">
          <h1 className="text-xl font-semibold">找不到股票 {c}</h1>
          <p className="mt-1 text-sm text-muted">{error.message}。請確認代號是否正確。</p>
        </div>
      );
    }
    return <SectionError title={`股票 ${c}`} error={error} />;
  }
  const q = o.quote;
  const prev = q.close !== null && q.change !== null ? q.close - q.change : null;
  const pct = prev ? (q.change! / prev) * 100 : null;
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-2xl font-semibold">{o.name}</h1>
            <span className="tabular text-lg text-muted">{o.code}</span>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">{o.market}</span>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">{o.industry}</span>
          </div>
          {o.company && (
            <p className="mt-1 text-xs text-muted">
              {o.company.fullName}
              {o.company.listedDate && ` · ${o.market}日期 ${o.company.listedDate}`}
              {o.company.capital && ` · 實收資本額 ${fmtNum(o.company.capital / 1e8, 1)} 億`}
            </p>
          )}
        </div>
        <WatchButton code={o.code} name={o.name} />
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <div className="tabular text-3xl font-semibold">{fmtPrice(q.close)}</div>
          <div className={`tabular text-sm ${trendClass(q.change)}`}>
            {trendArrow(q.change)} {fmtSigned(q.change, 2)}（{fmtPct(pct, 2)}）
          </div>
        </div>
        <dl className="tabular grid grid-cols-3 gap-x-6 gap-y-1 text-sm sm:grid-cols-6">
          {[
            ["開盤", fmtPrice(q.open)],
            ["最高", fmtPrice(q.high)],
            ["最低", fmtPrice(q.low)],
            ["成交量", `${fmtNum((q.volume ?? 0) / 1000, 0)} 張`],
            ["本益比", fmtNum(o.valuation?.pe)],
            ["殖利率", o.valuation?.yield ? `${fmtNum(o.valuation.yield)}%` : "—"],
            ["淨值比", fmtNum(o.valuation?.pb)],
            ["成交值", `${fmtNum((q.value ?? 0) / 1e8, 1)} 億`],
            ["資料日期", q.date],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col">
              <dt className="text-xs text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

// ───────────────────────── 進場價評估 ─────────────────────────

export async function EntrySection({ code }: Props) {
  const c = await resolve(code);
  let r;
  try {
    r = await getEntryReport(c);
  } catch (error) {
    if (error instanceof StockNotFoundError) return null;
    return <SectionError title="進出場價評估" error={error} />;
  }
  const toneOf = (tone: typeof r.status.tone) =>
    tone === "good" ? "bg-down-soft text-down" : tone === "bad" ? "bg-up-soft text-up" : "bg-surface-2";
  const toneCls = toneOf(r.status.tone);
  const diff = (v: number | null) => (v === null ? undefined : `距現價 ${fmtPct(((v - r.close) / r.close) * 100)}`);
  const peLabels = r.peHistory.map((p) => p.date);
  const showPe = r.peBand && r.peHistory.some((p) => p.pe !== null);

  return (
    <Card
      id="entry"
      title="進出場價評估"
      subtitle="綜合本益比、股價淨值比、殖利率三種估價法與技術面支撐壓力，計算參考進場區間與停利、停損價位"
      aside={
        <div className="flex items-center gap-2">
          <SourceTag source={r.source} />
          <div className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${toneCls}`}>目前評價：{r.status.label}</div>
        </div>
      }
    >
      <p className="mb-4 text-sm text-muted">{r.status.detail}</p>

      <h3 className="mb-2 text-sm font-semibold">進場建議</h3>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="現價" value={fmtPrice(r.close)} hint={`${r.closeDate} 收盤`} />
        <Stat label="第一批進場" value={fmtPrice(r.entry1)} hint={diff(r.entry1)} valueClass="text-accent" />
        <Stat label="第二批進場" value={fmtPrice(r.entry2)} hint={diff(r.entry2)} valueClass="text-accent" />
        <Stat label="停損參考" value={fmtPrice(r.stopLoss)} hint={diff(r.stopLoss)} />
      </div>

      <h3 className="mb-2 mt-5 text-sm font-semibold">出場建議</h3>
      <div className={`mb-3 rounded-lg px-3 py-2.5 text-sm ${toneOf(r.exitAdvice.tone)}`}>
        <span className="font-semibold">持有者：{r.exitAdvice.label}</span>
        <span className="ml-2 text-foreground/80">{r.exitAdvice.detail}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="第一停利（賣一半）" value={fmtPrice(r.exit1)} hint={diff(r.exit1)} valueClass="text-up" />
        <Stat label="第二停利（出清）" value={fmtPrice(r.exit2)} hint={diff(r.exit2)} valueClass="text-up" />
        <Stat
          label="移動停利"
          value={fmtPrice(r.trailingStop)}
          hint={r.trailingBasis ? `收盤${r.trailingBasis}` : "已低於月線，短線偏弱"}
        />
        <Stat
          label="報酬風險比"
          value={r.riskReward !== null ? `${fmtNum(r.riskReward, 1)} : 1` : "—"}
          hint={
            r.riskReward === null
              ? "資料不足"
              : r.riskReward >= 2
                ? "潛在報酬明顯大於風險"
                : r.riskReward >= 1
                  ? "報酬略大於風險"
                  : "風險大於報酬，宜保守"
          }
        />
      </div>

      <div className="mt-5">
        <EntryLadder report={r} />
      </div>

      <div className="relative mt-4 overflow-x-auto">
        <table className="tabular w-full min-w-[640px] text-sm">
          <caption className="sr-only">各估價方法的便宜價、合理價、昂貴價</caption>
          <thead className="border-b border-border text-xs text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3 text-left font-medium">估價方法</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">便宜價</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">合理價</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">昂貴價</th>
              <th scope="col" className="py-2 pl-3 text-left font-medium">計算依據</th>
            </tr>
          </thead>
          <tbody>
            {r.methods.map((m) => (
              <tr key={m.key} className={`border-b border-border ${m.included ? "" : "text-muted"}`}>
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  {m.name}
                  {!m.included && <span className="ml-1 text-xs font-normal">（未納入）</span>}
                </th>
                <td className="px-3 py-2 text-right">{fmtPrice(m.cheap)}</td>
                <td className="px-3 py-2 text-right">{fmtPrice(m.fair)}</td>
                <td className="px-3 py-2 text-right">{fmtPrice(m.expensive)}</td>
                <td className="py-2 pl-3 text-xs text-muted">
                  {m.basis}
                  {m.note && <div className="mt-0.5 text-warn">{m.note}</div>}
                </td>
              </tr>
            ))}
            <tr className="font-semibold">
              <th scope="row" className="py-2 pr-3 text-left">綜合（中位數）</th>
              <td className="px-3 py-2 text-right">{fmtPrice(r.cheap)}</td>
              <td className="px-3 py-2 text-right">{fmtPrice(r.fair)}</td>
              <td className="px-3 py-2 text-right">{fmtPrice(r.expensive)}</td>
              <td className="py-2 pl-3 text-xs font-normal text-muted">取納入方法的中位數</td>
            </tr>
          </tbody>
        </table>
      </div>

      {(showPe || r.pbBand) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          {showPe && r.peBand && (
            <div>
              <h3 className="mb-1 text-sm font-semibold">{r.historyLabel}本益比（倍）</h3>
              <p className="mb-2 text-xs text-muted">
                目前 {fmtNum(r.peBand.current)} 倍；虛線為便宜 / 合理 / 昂貴的本益比基準
              </p>
              <LineChart
                labels={peLabels}
                series={[{ name: "本益比", color: "var(--series-1)", values: r.peHistory.map((p) => p.pe) }]}
                refLines={[
                  { value: r.peBand.low, label: "便宜" },
                  { value: r.peBand.mid, label: "合理" },
                  { value: r.peBand.high, label: "昂貴" },
                ]}
                unit=" 倍"
                ariaLabel={`${r.historyLabel}本益比走勢，便宜 ${r.peBand.low} 倍、合理 ${r.peBand.mid} 倍、昂貴 ${r.peBand.high} 倍`}
              />
            </div>
          )}
          {r.pbBand && (
            <div>
              <h3 className="mb-1 text-sm font-semibold">{r.historyLabel}股價淨值比（倍）</h3>
              <p className="mb-2 text-xs text-muted">
                目前 {fmtNum(r.pbBand.current)} 倍；虛線為便宜 / 合理 / 昂貴的淨值比基準
              </p>
              <LineChart
                labels={peLabels}
                series={[{ name: "股價淨值比", color: "var(--series-3)", values: r.peHistory.map((p) => p.pb) }]}
                refLines={[
                  { value: r.pbBand.low, label: "便宜" },
                  { value: r.pbBand.mid, label: "合理" },
                  { value: r.pbBand.high, label: "昂貴" },
                ]}
                unit=" 倍"
                ariaLabel={`${r.historyLabel}股價淨值比走勢，便宜 ${r.pbBand.low} 倍、合理 ${r.pbBand.mid} 倍、昂貴 ${r.pbBand.high} 倍`}
              />
            </div>
          )}
        </div>
      )}

      <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted">
        {r.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      <p className="mt-4 text-xs">
        <a href="#ai" className="text-accent hover:underline">
          想在到價時收到通知？到上方「AI 工具」的「到價通知」一鍵帶入以上價位 ↑
        </a>
      </p>
    </Card>
  );
}

// ───────────────────────── 技術面 ─────────────────────────

export async function TechnicalSection({ code }: Props) {
  const c = await resolve(code);
  let t;
  try {
    t = await getTechnicalReport(c);
  } catch (error) {
    return <SectionError title="技術面" error={error} />;
  }
  return (
    <Card
      id="technical"
      title="技術面"
      subtitle={`資料至 ${t.lastDate} · 日 K、均線、布林通道、KD / RSI / MACD`}
      aside={
        <div className="flex items-center gap-2">
          <SourceTag source={t.source} />
          <ScoreBadge score={t.score} />
        </div>
      }
    >
      <PriceChart data={t.chart} />

      <div className="mt-5 grid gap-5 md:grid-cols-[1fr_1fr] [&>*]:min-w-0">
        <div>
          <h3 className="mb-2 text-sm font-semibold">訊號判讀</h3>
          <ReasonList reasons={t.score.reasons} />
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="RSI(14)" value={fmtNum(t.rsi, 1)} />
            <Stat label="K / D" value={`${fmtNum(t.k, 1)} / ${fmtNum(t.d, 1)}`} />
            <Stat label="MACD 柱狀體" value={fmtNum(t.macd.hist, 2)} valueClass={trendClass(t.macd.hist)} />
            <Stat label="量比（今日 / 20 日均量）" value={t.volumeRatio ? `${t.volumeRatio} 倍` : "—"} />
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <h3 className="mb-1 text-xs font-semibold text-muted">下方支撐</h3>
              <ul className="tabular space-y-0.5">
                {t.supports.length ? (
                  t.supports.map((s) => (
                    <li key={s.label} className="flex justify-between gap-2">
                      <span className="text-muted">{s.label}</span>
                      {fmtPrice(s.price)}
                    </li>
                  ))
                ) : (
                  <li className="text-muted">現價已在所有支撐之下</li>
                )}
              </ul>
            </div>
            <div>
              <h3 className="mb-1 text-xs font-semibold text-muted">上方壓力</h3>
              <ul className="tabular space-y-0.5">
                {t.resistances.length ? (
                  t.resistances.map((s) => (
                    <li key={s.label} className="flex justify-between gap-2">
                      <span className="text-muted">{s.label}</span>
                      {fmtPrice(s.price)}
                    </li>
                  ))
                ) : (
                  <li className="text-muted">現價已突破所有壓力</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

// ───────────────────────── 基本面 ─────────────────────────

export async function FundamentalSection({ code }: Props) {
  const c = await resolve(code);
  let f;
  try {
    f = await getFundamentalReport(c);
  } catch (error) {
    if (error instanceof StockNotFoundError) return null;
    return <SectionError title="基本面" error={error} />;
  }
  const rev = f.revenue;
  const yi = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${fmtNum(n, 1)} 億`);
  return (
    <Card
      id="fundamental"
      title="基本面"
      subtitle={`財報 ${f.statementPeriod ?? "—"} · 營收 ${rev?.ym ?? "—"}`}
      aside={
        <div className="flex items-center gap-2">
          <SourceTag source={f.source} />
          <ScoreBadge score={f.score} />
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat
          label="近四季 EPS"
          value={f.epsTtm !== null ? `${fmtNum(f.epsTtm)} 元` : "—"}
          hint={
            f.epsGrowthPct !== null ? (
              <span className={trendClass(f.epsGrowthPct)}>較前四季 {fmtPct(f.epsGrowthPct)}</span>
            ) : f.source === "證交所" ? (
              "收盤價 ÷ 本益比"
            ) : undefined
          }
        />
        <Stat
          label="今年累計 EPS"
          value={f.epsCumulative !== null ? `${fmtNum(f.epsCumulative)} 元` : "—"}
          hint={f.epsAnnualized !== null ? `年化約 ${fmtNum(f.epsAnnualized)} 元` : undefined}
        />
        <Stat label={f.source === "FinMind" ? "ROE（近四季）" : "年化 ROE"} value={fmtPct(f.roeAnnualized, 1, false)} />
        <Stat label="毛利率" value={fmtPct(f.profit?.grossMargin, 1, false)} hint={f.statementPeriod ?? undefined} />
        <Stat label="營業利益率" value={fmtPct(f.profit?.opMargin, 1, false)} />
        <Stat label="稅後淨利率" value={fmtPct(f.profit?.netMargin, 1, false)} />
        <Stat label="負債比" value={fmtPct(f.debtRatio, 1, false)} />
        <Stat label="流動比率" value={fmtPct(f.currentRatio, 0, false)} />
        <Stat label="每股淨值" value={f.bvps !== null ? `${fmtNum(f.bvps)} 元` : "—"} />
        {f.cashFlow && (
          <>
            <Stat label="營業現金流（近四季）" value={yi(f.cashFlow.operatingTtm)} />
            <Stat label="資本支出（近四季）" value={yi(f.cashFlow.capexTtm)} />
            <Stat
              label="自由現金流（近四季）"
              value={yi(f.cashFlow.fcfTtm)}
              valueClass={f.cashFlow.fcfTtm !== null && f.cashFlow.fcfTtm < 0 ? "text-down" : ""}
            />
          </>
        )}
      </div>

      {rev && (
        <div className="mt-4 rounded-lg border border-border p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">{rev.ym} 月營收</h3>
            <span className="tabular">{fmtYiFromThousand(rev.revenue)}</span>
          </div>
          <dl className="tabular mt-2 grid grid-cols-3 gap-2 text-xs">
            <div>
              <dt className="text-muted">月增率</dt>
              <dd className={trendClass(rev.momPct)}>{fmtPct(rev.momPct)}</dd>
            </div>
            <div>
              <dt className="text-muted">年增率</dt>
              <dd className={trendClass(rev.yoyPct)}>{fmtPct(rev.yoyPct)}</dd>
            </div>
            <div>
              <dt className="text-muted">累計年增率</dt>
              <dd className={trendClass(rev.cumYoyPct)}>{fmtPct(rev.cumYoyPct)}</dd>
            </div>
          </dl>
          {rev.note && rev.note !== "-" && <p className="mt-2 text-xs text-muted">公司說明：{rev.note}</p>}
        </div>
      )}

      <SubTitle>評分理由</SubTitle>
      <ReasonList reasons={f.score.reasons} />

      {f.revenueHistory.length > 0 && (
        <>
          <SubTitle>近 {f.revenueHistory.length} 個月營收（億元）</SubTitle>
          <BarChart
            data={f.revenueHistory.map((r) => ({
              label: r.ym.slice(2).replace("-", "/"),
              value: r.revenue,
              details: [`年增 ${fmtPct(r.yoyPct)}`, `月增 ${fmtPct(r.momPct)}`],
            }))}
            unit=" 億"
            ariaLabel="每月營收長條圖"
          />
        </>
      )}

      {f.quarters.length > 0 && (
        <>
          <SubTitle>近 {f.quarters.length} 季 EPS（元，單季）</SubTitle>
          <BarChart
            data={f.quarters.map((q) => ({
              label: q.label.slice(2),
              value: q.eps,
              details: [`營收 ${fmtNum(q.revenue, 1)} 億`],
            }))}
            unit=" 元"
            ariaLabel="單季 EPS 長條圖"
          />
          {f.quarters.some((q) => q.grossMargin !== null || q.netMargin !== null) && (
            <>
              <SubTitle>三率走勢（%，單季）</SubTitle>
              <LineChart
                labels={f.quarters.map((q) => q.label.slice(2))}
                series={[
                  { name: "毛利率", color: "var(--series-1)", values: f.quarters.map((q) => q.grossMargin) },
                  { name: "營益率", color: "var(--series-2)", values: f.quarters.map((q) => q.opMargin) },
                  { name: "淨利率", color: "var(--series-3)", values: f.quarters.map((q) => q.netMargin) },
                ]}
                unit="%"
                digits={1}
                height={180}
                ariaLabel="單季毛利率、營業利益率、稅後淨利率走勢"
              />
            </>
          )}
        </>
      )}

      {(f.dividendYears.length > 0 || f.dividends.length > 0) && (
        <details className="mt-5 text-xs">
          <summary className="cursor-pointer text-sm font-semibold hover:text-accent">股利紀錄</summary>
          {f.dividendYears.length > 0 && (
            <table className="tabular mt-2 w-full">
              <caption className="mb-1 text-left text-muted">依除息年度彙總</caption>
              <thead className="text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="py-1 text-left font-medium">年度</th>
                  <th scope="col" className="py-1 text-right font-medium">現金股利</th>
                  <th scope="col" className="py-1 text-right font-medium">股票股利</th>
                </tr>
              </thead>
              <tbody>
                {f.dividendYears.map((y) => (
                  <tr key={y.year} className="border-b border-border last:border-0">
                    <td className="py-1">{y.year}</td>
                    <td className="py-1 text-right">{fmtNum(y.cash, 2)}</td>
                    <td className="py-1 text-right">{fmtNum(y.stock, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <table className="tabular mt-3 w-full">
            <caption className="mb-1 text-left text-muted">各次分派</caption>
            <thead className="text-muted">
              <tr className="border-b border-border">
                <th scope="col" className="py-1 text-left font-medium">所屬期間</th>
                <th scope="col" className="py-1 text-right font-medium">現金</th>
                <th scope="col" className="py-1 text-right font-medium">股票</th>
                <th scope="col" className="py-1 text-right font-medium">除息日</th>
                <th scope="col" className="py-1 text-right font-medium">發放日</th>
              </tr>
            </thead>
            <tbody>
              {f.dividends.slice(0, 16).map((d, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <td className="py-1">{d.period}</td>
                  <td className="py-1 text-right">{fmtNum(d.cash, 4)}</td>
                  <td className="py-1 text-right">{fmtNum(d.stock, 4)}</td>
                  <td className="py-1 text-right">{d.exDate ?? "—"}</td>
                  <td className="py-1 text-right">{d.payDate ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </Card>
  );
}

// ───────────────────────── 籌碼面 ─────────────────────────

export async function ChipSection({ code }: Props) {
  const c = await resolve(code);
  let ch;
  try {
    ch = await getChipReport(c);
  } catch (error) {
    if (error instanceof StockNotFoundError) return null;
    return <SectionError title="籌碼面" error={error} />;
  }
  const recent = ch.institutional.slice(0, 10);
  const maxAbs = Math.max(1, ...recent.map((d) => Math.abs(d.total)));
  const tdcc = ch.tdcc[0];
  const tdccPrev = ch.tdcc[1];
  const m = ch.margin;
  const marginDiff = m?.marginToday != null && m.marginPrev != null ? m.marginToday - m.marginPrev : null;
  const shortDiff = m?.shortToday != null && m.shortPrev != null ? m.shortToday - m.shortPrev : null;

  // 累計買賣超（舊到新）
  const chronological = [...ch.institutional].reverse();
  const cumulative = (key: "foreign" | "trust" | "dealer") => {
    let acc = 0;
    return chronological.map((d) => (acc += d[key]));
  };

  return (
    <Card
      id="chips"
      title="籌碼面"
      subtitle="三大法人 · 融資融券 · 外資持股 · 集保股權分散 · 券商分點集中度"
      aside={
        <div className="flex items-center gap-2">
          <SourceTag source={ch.source} />
          <ScoreBadge score={ch.score} />
        </div>
      }
    >
      <ReasonList reasons={ch.score.reasons} />

      {ch.sums.length > 0 && (
        <>
          <SubTitle>三大法人累計買賣超（張）</SubTitle>
          <div className="relative overflow-x-auto">
            <table className="tabular w-full min-w-[420px] text-xs">
              <thead className="text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="py-1 text-left font-medium">期間</th>
                  <th scope="col" className="py-1 text-right font-medium">外資</th>
                  <th scope="col" className="py-1 text-right font-medium">投信</th>
                  <th scope="col" className="py-1 text-right font-medium">自營商</th>
                  <th scope="col" className="py-1 text-right font-medium">合計</th>
                </tr>
              </thead>
              <tbody>
                {ch.sums.map(({ days, sum }) => (
                  <tr key={days} className="border-b border-border last:border-0">
                    <th scope="row" className="py-1 text-left font-normal">近 {days} 日</th>
                    <td className={`py-1 text-right ${trendClass(sum.foreign)}`}>{fmtSigned(sum.foreign)}</td>
                    <td className={`py-1 text-right ${trendClass(sum.trust)}`}>{fmtSigned(sum.trust)}</td>
                    <td className={`py-1 text-right ${trendClass(sum.dealer)}`}>{fmtSigned(sum.dealer)}</td>
                    <td className={`py-1 text-right font-medium ${trendClass(sum.total)}`}>{fmtSigned(sum.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {chronological.length >= 10 && (
        <>
          <SubTitle>近 {chronological.length} 日法人累計買賣超走勢（張）</SubTitle>
          <LineChart
            labels={chronological.map((d) => d.date.slice(5))}
            series={[
              { name: "外資", color: "var(--series-1)", values: cumulative("foreign") },
              { name: "投信", color: "var(--series-2)", values: cumulative("trust") },
              { name: "自營商", color: "var(--series-3)", values: cumulative("dealer") },
            ]}
            refLines={[{ value: 0, label: "" }]}
            digits={0}
            unit=" 張"
            height={190}
            ariaLabel="外資、投信、自營商累計買賣超走勢"
          />
        </>
      )}

      <SubTitle>每日買賣超（張，近 {recent.length} 個交易日）</SubTitle>
      <div className="relative overflow-x-auto">
        <table className="tabular w-full min-w-[480px] text-xs">
          <thead className="text-muted">
            <tr className="border-b border-border">
              <th scope="col" className="py-1 text-left font-medium">日期</th>
              <th scope="col" className="py-1 text-right font-medium">外資</th>
              <th scope="col" className="py-1 text-right font-medium">投信</th>
              <th scope="col" className="py-1 text-right font-medium">自營商</th>
              <th scope="col" className="py-1 text-right font-medium">合計</th>
              <th scope="col" className="w-28 py-1 pl-3 text-left font-medium">
                <span className="sr-only">合計圖示</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {recent.map((d) => (
              <tr key={d.date} className="border-b border-border">
                <td className="py-1">{d.date.slice(5)}</td>
                <td className={`py-1 text-right ${trendClass(d.foreign)}`}>{fmtSigned(d.foreign)}</td>
                <td className={`py-1 text-right ${trendClass(d.trust)}`}>{fmtSigned(d.trust)}</td>
                <td className={`py-1 text-right ${trendClass(d.dealer)}`}>{fmtSigned(d.dealer)}</td>
                <td className={`py-1 text-right font-medium ${trendClass(d.total)}`}>{fmtSigned(d.total)}</td>
                <td className="py-1 pl-3" aria-hidden>
                  <div className="relative h-2.5 w-24">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
                    <div
                      className={`absolute inset-y-0 rounded-sm ${d.total >= 0 ? "left-1/2 bg-up" : "right-1/2 bg-down"}`}
                      style={{ width: `${(Math.abs(d.total) / maxAbs) * 50}%` }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {m && (
        <>
          <SubTitle>融資融券（張，最近一個交易日）</SubTitle>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Stat
              label="融資餘額"
              value={fmtNum(m.marginToday, 0)}
              hint={
                <span className={trendClass(marginDiff)}>
                  較前日 {fmtSigned(marginDiff)}
                  {m.marginLimit ? ` · 使用率 ${fmtNum(((m.marginToday ?? 0) / m.marginLimit) * 100, 2)}%` : ""}
                </span>
              }
            />
            <Stat
              label="融券餘額"
              value={fmtNum(m.shortToday, 0)}
              hint={
                <span className={trendClass(shortDiff)}>
                  較前日 {fmtSigned(shortDiff)}
                  {m.shortToday && m.marginToday ? ` · 券資比 ${fmtNum((m.shortToday / m.marginToday) * 100, 2)}%` : ""}
                </span>
              }
            />
          </div>
          {ch.marginHistory.length >= 10 && (
            <div className="mt-3">
              <LineChart
                labels={ch.marginHistory.map((d) => d.date.slice(5))}
                series={[{ name: "融資餘額", color: "var(--series-2)", values: ch.marginHistory.map((d) => d.margin) }]}
                digits={0}
                unit=" 張"
                height={150}
                ariaLabel={`近 ${ch.marginHistory.length} 日融資餘額走勢`}
              />
            </div>
          )}
        </>
      )}

      {ch.foreignRatio.length >= 10 && (
        <>
          <SubTitle>外資持股比例（目前 {fmtNum(ch.foreignRatio.at(-1)!.ratio)}%）</SubTitle>
          <LineChart
            labels={ch.foreignRatio.map((d) => d.date.slice(5))}
            series={[{ name: "外資持股", color: "var(--series-1)", values: ch.foreignRatio.map((d) => d.ratio) }]}
            unit="%"
            height={150}
            ariaLabel="外資持股比例走勢"
          />
        </>
      )}

      {tdcc && (
        <>
          <SubTitle>集保股權分散（{tdcc.date} 當週）</SubTitle>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat
              label="千張大戶持股"
              value={`${fmtNum(tdcc.bigHolderPct)}%`}
              hint={tdccPrev ? `較前週 ${fmtSigned(tdcc.bigHolderPct - tdccPrev.bigHolderPct, 2)}` : undefined}
            />
            <Stat
              label="400 張以上"
              value={`${fmtNum(tdcc.over400Pct)}%`}
              hint={tdccPrev ? `較前週 ${fmtSigned(tdcc.over400Pct - tdccPrev.over400Pct, 2)}` : undefined}
            />
            <Stat
              label="50 張以下散戶"
              value={`${fmtNum(tdcc.retailPct)}%`}
              hint={tdccPrev ? `較前週 ${fmtSigned(tdcc.retailPct - tdccPrev.retailPct, 2)}` : undefined}
            />
            <Stat
              label="股東人數"
              value={fmtNum(tdcc.holders, 0)}
              hint={tdccPrev ? `較前週 ${fmtSigned(tdcc.holders - tdccPrev.holders)}` : undefined}
            />
          </div>
          {ch.tdcc.length < 2 && (
            <p className="mt-2 text-xs text-muted">
              集保開放資料只提供最新一週（FinMind 的歷史股權分級表需付費會員），系統每週會自動存入 MongoDB，累積後即可看到週變化。
            </p>
          )}
        </>
      )}
    </Card>
  );
}

// ───────────────────────── 新聞 ─────────────────────────

function timeAgo(iso: string | null, now: number): string {
  if (!iso) return "時間不明";
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (mins < 60) return `${mins} 分鐘前`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} 小時前`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} 天前`;
  return `${Math.round(days / 30)} 個月前`;
}

const dateFmt = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export async function NewsSection({ code }: Props) {
  const c = await resolve(code);
  let news;
  try {
    news = await getNewsReport(c);
  } catch (error) {
    if (error instanceof StockNotFoundError) return null;
    return <SectionError title="相關新聞" error={error} />;
  }
  const now = news.generatedAt;
  const items: NewsView[] = news.items.map((n) => ({
    title: n.title,
    link: n.link,
    source: n.source,
    feed: n.feed,
    ago: timeAgo(n.publishedAt, now),
    dateText: n.publishedAt ? dateFmt.format(new Date(n.publishedAt)) : "",
    isoDate: n.publishedAt,
  }));
  const weekAgo = now - 7 * 86_400_000;
  const lastWeek = news.items.filter((n) => n.publishedAt && Date.parse(n.publishedAt) >= weekAgo).length;

  return (
    <Card
      id="news"
      title="相關新聞"
      subtitle={`Yahoo股市個股新聞與 Google 新聞（「${news.name} ${news.code}」）· 近 7 天 ${lastWeek} 則 · 每 15 分鐘更新`}
    >
      {news.errors.length > 0 && <p className="mb-3 text-xs text-warn">{news.errors.join("；")}</p>}
      <NewsList items={items} />
      <p className="mt-4 text-xs text-muted">新聞標題與連結來自各媒體 RSS，點擊後前往原網站閱讀；內容不代表本網站立場。</p>
    </Card>
  );
}
// ───────────────────────── 綜合建議 ─────────────────────────

// 台股慣例：紅色＝偏多、綠色＝偏空
const VERDICT_TONE: Record<Tone, { soft: string; text: string; bar: string }> = {
  good: { soft: "bg-up-soft", text: "text-up", bar: "bg-up" },
  bad: { soft: "bg-down-soft", text: "text-down", bar: "bg-down" },
  neutral: { soft: "bg-surface-2", text: "text-foreground", bar: "bg-muted" },
};

export async function VerdictSection({ code }: Props) {
  const c = await resolve(code);
  let v;
  try {
    v = await getVerdictReport(c);
  } catch (error) {
    if (error instanceof StockNotFoundError) return null;
    return <SectionError title="綜合建議" error={error} />;
  }
  const act = VERDICT_TONE[v.action.tone];
  const tr = VERDICT_TONE[v.trend.tone];
  const { prices } = v;

  return (
    <Card
      id="summary"
      title="綜合建議"
      subtitle="依技術面（趨勢）30%、基本面 25%、籌碼面 15%、評價 10%、國際盤與夜盤 10%、外資報告 10% 加權（沒有外資報告時不計入），整理目前趨勢與操作方向"
      aside={
        <div className={`flex items-center gap-2 rounded-lg px-3 py-1.5 ${act.soft} ${act.text}`}>
          <span className="tabular text-xl font-semibold">{v.score}</span>
          <span className="text-xs">/ 100<br />綜合分數</span>
        </div>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
        {/* 結論 */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-md px-3 py-1 text-base font-semibold ${act.soft} ${act.text}`}>
              {v.action.label}
            </span>
            <span className={`rounded-md border border-border px-2.5 py-1 text-sm ${tr.text}`}>
              目前趨勢：{v.trend.label}
              {v.trend.change20 !== null && (
                <span className="tabular ml-1.5 text-xs text-muted">近 20 日 {fmtPct(v.trend.change20)}</span>
              )}
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed">{v.summary}</p>
          <p className="mt-1.5 text-xs text-muted">{v.trend.detail}。</p>

          <dl className="mt-4 grid grid-cols-3 gap-3">
            {[
              ["第一批進場", prices.entry1, "text-accent"],
              ["第一停利", prices.exit1, "text-up"],
              ["停損", prices.stopLoss, ""],
            ].map(([label, value, cls]) => (
              <div key={label as string} className="rounded-lg bg-surface-2 px-3 py-2">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className={`tabular mt-0.5 font-semibold ${cls}`}>{fmtPrice(value as number | null)}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* 四個面向 */}
        <ul className="space-y-2.5">
          {v.dimensions.map((d) => {
            const t = VERDICT_TONE[d.tone];
            return (
              <li key={d.key}>
                <a href={d.anchor} className="group block rounded-lg border border-border px-3 py-2 transition-colors hover:border-border-strong">
                  <div className="flex items-center gap-3">
                    <span className="w-16 shrink-0 text-sm font-medium">{d.name}</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                      <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${d.score}%` }} />
                    </div>
                    <span className={`tabular w-24 shrink-0 text-right text-xs ${t.text}`}>
                      {d.key === "valuation" ? d.label : `${d.score} · ${d.label}`}
                    </span>
                  </div>
                  {d.highlight && <p className="mt-1 truncate text-xs text-muted group-hover:text-foreground">{d.highlight}</p>}
                </a>
              </li>
            );
          })}
          {v.missing.length > 0 && (
            <li className="text-xs text-muted">{v.missing.join("、")}資料暫時無法取得，未納入綜合分數。</li>
          )}
        </ul>
      </div>

      {v.global && (
        <div id="global" className="mt-5 scroll-mt-4 border-t border-border pt-4">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">國際盤與夜盤</h3>
            <span className="text-xs text-muted">
              {v.global.primary ? `這檔主要參考：${v.global.primary}` : ""}
            </span>
          </div>
          <p className={`mb-3 rounded-md px-3 py-2 text-sm ${VERDICT_TONE[v.global.outlook.tone].soft}`}>
            {v.global.outlook.text}
          </p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ...(v.global.night
                ? [{ id: "night", name: `台指期夜盤 · ${v.global.night.contract}`, last: v.global.night.last, pct: v.global.night.changePct, time: `${v.global.night.time}${v.global.night.source === "每日行情" ? "（每日行情）" : ""}` }]
                : []),
              ...(v.global.adr
                ? [{ id: "adr", name: `${v.global.adr.symbol} ADR${v.global.adr.premiumPct !== null ? ` · 溢價 ${fmtNum(v.global.adr.premiumPct, 1)}%` : ""}`, last: v.global.adr.last, pct: v.global.adr.changePct, time: v.global.adr.time }]
                : []),
              ...v.global.us.map((q) => ({ id: q.id, name: q.name, last: q.last, pct: q.changePct, time: q.time })),
            ].map((q) => (
              <li key={q.id} className="rounded-md border border-border px-3 py-2">
                <div className="truncate text-xs text-muted">{q.name}</div>
                <div className="tabular flex items-baseline justify-between gap-2">
                  <span className="font-medium">{fmtNum(q.last, 2)}</span>
                  <span className={`text-sm ${trendClass(q.id === "usdtwd" ? 0 : q.pct)}`}>{fmtPct(q.pct, 2)}</span>
                </div>
                <div className="tabular text-[11px] text-muted">{q.time}</div>
              </li>
            ))}
          </ul>
          {!v.global.night && <p className="mt-2 text-xs text-muted">台指期夜盤資料暫時無法取得。</p>}
          <p className="mt-2 text-[11px] text-muted">美股資料來自 Yahoo Finance（約 10 分鐘更新），夜盤來自期交所；時間為台北時間。</p>
        </div>
      )}

      {v.foreign && <ForeignBlock f={v.foreign} />}

      {(v.pros.length > 0 || v.risks.length > 0) && (
        <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          {[
            ["主要利多", v.pros, "text-up", "▲"],
            ["主要風險", v.risks, "text-down", "▼"],
          ].map(([title, items, cls, icon]) => (
            <div key={title as string}>
              <h3 className="mb-2 text-sm font-semibold">{title as string}</h3>
              {(items as typeof v.pros).length ? (
                <ul className="space-y-1.5 text-sm">
                  {(items as typeof v.pros).map((p) => (
                    <li key={p.text} className="flex gap-2">
                      <span aria-hidden className={`mt-0.5 text-[10px] ${cls}`}>{icon as string}</span>
                      <span>
                        <span className="mr-1.5 text-xs text-muted">{p.dimension}</span>
                        {p.text}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">目前沒有明顯{title === "主要利多" ? "利多" : "風險"}訊號。</p>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 text-[11px] text-muted">以上為依公開資料計算的參考結果，不構成投資建議，請自行判斷並控制風險。</p>
    </Card>
  );
}

const RATING_CLASS: Record<string, string> = { 正向: "text-up", 中立: "text-foreground", 負向: "text-down" };
const ACTION_CLASS: Record<string, string> = { 調升: "text-up", 調降: "text-down", 維持: "text-muted" };

/** 外資報告重點：券商評等、目標價與共識 */
function ForeignBlock({ f }: { f: ForeignReport }) {
  const tone: Tone = f.score ? (f.score.score >= 55 ? "good" : f.score.score <= 45 ? "bad" : "neutral") : "neutral";
  const c = f.consensus;
  return (
    <div id="foreign" className="mt-5 scroll-mt-4 border-t border-border pt-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">外資報告重點</h3>
        <span className="text-xs text-muted">近 {f.days} 天財經新聞整理</span>
      </div>
      <p className={`mb-3 rounded-md px-3 py-2 text-sm leading-relaxed ${VERDICT_TONE[tone].soft}`}>{f.summary}</p>

      {(c || f.factset) && (
        <dl className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["目標價中位數", c ? `${fmtNum(c.median, 0)} 元` : "—", ""],
            ["潛在漲幅", c ? fmtPct(c.upsidePct) : "—", c ? trendClass(c.upsidePct) : ""],
            ["目標價區間", c ? (c.count > 1 ? `${fmtNum(c.low, 0)}～${fmtNum(c.high, 0)}` : `${fmtNum(c.low, 0)}`) : "—", ""],
            ["FactSet 共識", f.factset ? `${fmtNum(f.factset.target, 0)} 元` : "—", ""],
          ].map(([label, value, cls]) => (
            <div key={label} className="rounded-lg bg-surface-2 px-3 py-2">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className={`tabular mt-0.5 font-semibold ${cls}`}>{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {f.brokers.length > 0 && (
        <div className="-mx-1 mb-3 overflow-x-auto px-1">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-1.5 pr-3 font-normal">外資</th>
                <th className="py-1.5 pr-3 font-normal">最新報導</th>
                <th className="py-1.5 pr-3 font-normal">評等</th>
                <th className="py-1.5 pr-3 font-normal">目標價動作</th>
                <th className="py-1.5 text-right font-normal">目標價</th>
              </tr>
            </thead>
            <tbody>
              {f.brokers.map((b) => (
                <tr key={b.broker} className="border-b border-border/60 last:border-0">
                  <td className="py-1.5 pr-3 font-medium">
                    <a href={b.link} target="_blank" rel="noopener noreferrer" className="hover:underline" title={b.title}>
                      {b.broker}
                    </a>
                  </td>
                  <td className="tabular py-1.5 pr-3 text-muted">{b.date ?? "—"}</td>
                  <td className={`py-1.5 pr-3 ${b.rating ? RATING_CLASS[b.rating] : "text-muted"}`}>{b.rating ?? "—"}</td>
                  <td className={`py-1.5 pr-3 ${b.action ? ACTION_CLASS[b.action] : "text-muted"}`}>{b.action ?? "—"}</td>
                  <td className="tabular py-1.5 text-right">{b.target !== null ? fmtNum(b.target, 0) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {f.mentions.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs text-muted hover:text-foreground">相關報導標題（{f.mentions.length} 則）</summary>
          <ul className="mt-2 space-y-1.5">
            {f.mentions.map((m) => (
              <li key={m.link} className="flex gap-2">
                <span className="tabular shrink-0 text-xs text-muted">{m.date?.slice(5) ?? ""}</span>
                <a href={m.link} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {m.title}
                  <span className="ml-1.5 text-xs text-muted">{m.source}</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="mt-2 text-[11px] text-muted">
        外資研究報告原文需付費訂閱，這裡是從 Google 新聞搜尋媒體報導的標題，自動辨識券商、評等與目標價後彙整，可能漏抓或誤判，請點開原文確認。
      </p>
    </div>
  );
}

// ───────────────────────── 券商分點 ─────────────────────────

export async function BrokerSection({ code }: Props) {
  const c = await resolve(code);
  let report;
  try {
    const o = await getOverview(c);
    report = await getBrokerReport(c, o.quote.close ?? null);
  } catch (error) {
    if (error instanceof StockNotFoundError) return null;
    return <SectionError title="券商分點" error={error} />;
  }
  return (
    <Card
      id="brokers"
      title="券商分點進出"
      subtitle="主力進出：各區間買超、賣超前 15 名券商分點，以及籌碼集中度、主力成本、外資與官股券商動向"
    >
      {report.periods.length === 0 ? (
        <p className="text-sm text-muted">這檔股票目前沒有券商分點資料。</p>
      ) : (
        <>
          {report.insights.length > 0 && (
            <ul className="mb-4 space-y-1.5 text-sm">
              {report.insights.map((i) => (
                <li key={i.text} className="flex gap-2">
                  <span aria-hidden className={`mt-0.5 text-[10px] ${i.tone === "good" ? "text-up" : i.tone === "bad" ? "text-down" : "text-muted"}`}>
                    {i.tone === "good" ? "▲" : i.tone === "bad" ? "▼" : "●"}
                  </span>
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          )}
          <BrokerFlow periods={report.periods} />
        </>
      )}
      <p className="mt-4 text-[11px] text-muted">
        資料來源：富邦證券 e-Broker 主力進出（收盤後更新）。籌碼集中度 =（買超前 15 名合計 − 賣超前 15 名合計）÷ 區間成交量；分點名稱可點開看明細。
      </p>
    </Card>
  );
}

// ───────────────────────── AI 研究助理 ─────────────────────────

export async function AiSection({ code }: Props) {
  const c = await resolve(code);
  let o;
  try {
    o = await getOverview(c);
  } catch {
    return null;
  }
  const { hasAi, hasNotify } = await integrationFlags();
  return (
    <Card
      id="ai"
      title="AI 工具"
      subtitle="使用你自己的 Gemini / Claude API key 與通知管道：點選下方按鈕產生研究報告、提問、摘要新聞或設定到價通知"
    >
      <StockAiTools code={c} name={o.name} hasAi={hasAi} hasNotify={hasNotify} />
      <p className="mt-4 text-[11px] text-muted">AI 內容依本站公開資料產生，可能有誤，不構成投資建議。</p>
    </Card>
  );
}
