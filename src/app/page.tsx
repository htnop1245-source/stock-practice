import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ProductPreview from "@/components/landing/ProductPreview";
import {
  HeroActions,
  HeroActionsFallback,
  LiveMarket,
  LiveMarketFallback,
  MyWatchlist,
  WeeklySectors,
  WeeklySectorsFallback,
} from "@/components/landing/LiveSections";

export const metadata: Metadata = {
  title: "台股分析網｜基本面、技術面、籌碼面評分與參考進場價",
};

const PILLARS = [
  {
    no: "01",
    title: "基本面",
    items: ["月營收年增率與累計年增", "EPS、毛利率、營業利益率", "本益比、股價淨值比、殖利率"],
  },
  {
    no: "02",
    title: "技術面",
    items: ["日 K 線與 5 日至 240 日均線", "KD、MACD、RSI、布林通道", "成交量變化與支撐位置"],
  },
  {
    no: "03",
    title: "籌碼面",
    items: ["外資、投信、自營商買賣超", "融資融券增減", "集保股權分散與大戶持股"],
  },
  {
    no: "04",
    title: "新聞面",
    items: ["彙整近 7 天個股新聞", "以標題判斷偏多或偏空", "族群題材熱度"],
  },
];

const METHODS = [
  { name: "本益比法", basis: "近四季 EPS × 歷史本益比區間", low: 18, mid: 46, high: 74 },
  { name: "股價淨值比法", basis: "每股淨值 × 歷史股價淨值比區間", low: 10, mid: 38, high: 66 },
  { name: "殖利率法", basis: "平均現金股利 ÷ 殖利率 6%／5%／4%", low: 26, mid: 50, high: 80 },
];
const PRICE_AT = 42; // 範例：現價位置（%）

const STEPS = [
  ["註冊帳號", "只需 Email、姓名與基本資料，免費使用全部功能。"],
  ["搜尋與關注", "輸入代號或名稱查看完整分析，把有興趣的股票加入關注。"],
  ["設定目標價", "依參考進場價設定你的目標價，股價跌到目標價時在總覽標示出來。"],
];

export default function LandingPage() {
  return (
    <div>
      {/* ─────────── Hero ─────────── */}
      <section className="grid-lines relative overflow-hidden bg-nav text-nav-fg">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-16 sm:pt-24 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="text-xs tracking-[0.25em] text-gold">TAIWAN EQUITY RESEARCH</p>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.2] tracking-tight sm:text-5xl">
              台股的功課，
              <br />
              我來迅速摘要解析。
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-8 text-nav-muted">
              台股分析網整合證交所、櫃買中心、期交所與公開資訊觀測站的公開資料，替每一檔上市櫃股票做基本面、技術面、籌碼面評分，並以三種估價法算出參考進場價。
            </p>
            <div className="mt-9">
              <Suspense fallback={<HeroActionsFallback />}>
                <HeroActions />
              </Suspense>
            </div>
            <p className="mt-8 text-[11px] text-nav-muted/80">免費使用・資料每日自動更新・規則透明可檢驗</p>
          </div>
          <ProductPreview />
        </div>

        {/* 即時行情 */}
        <div className="border-t border-white/10 bg-black/15">
          <div className="mx-auto max-w-6xl">
            <Suspense fallback={<LiveMarketFallback />}>
              <LiveMarket />
            </Suspense>
          </div>
        </div>
      </section>

      {/* ─────────── 我關注的股票（登入後才顯示） ─────────── */}
      <Suspense fallback={null}>
        <MyWatchlist />
      </Suspense>

      {/* ─────────── 四個面向 ─────────── */}
      <section className="mx-auto max-w-6xl px-4 py-24">
        <SectionIntro
          eyebrow="ANALYSIS"
          title="四個面向，拆解一檔股票"
          text="每個面向都依明確規則計算分數，並列出加分與扣分的原因。你看到的不只是結論，還有結論怎麼來。"
        />
        <div className="mt-12 grid gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p) => (
            <div key={p.title} className="bg-surface p-6">
              <p className="tabular text-xs text-gold">{p.no}</p>
              <h3 className="mt-3 text-lg font-semibold">{p.title}</h3>
              <ul className="mt-4 space-y-2 text-sm text-muted">
                {p.items.map((it) => (
                  <li key={it} className="flex gap-2">
                    <span aria-hidden className="mt-2 h-px w-3 shrink-0 bg-border-strong" />
                    {it}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* ─────────── 進場價 ─────────── */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-24 lg:grid-cols-[1fr_1.15fr]">
          <SectionIntro
            eyebrow="ENTRY PRICE"
            title="進場價，不只一個數字"
            text="同時用本益比、股價淨值比、殖利率三種方法估算便宜價、合理價與昂貴價，並對照這檔股票自己的歷史區間。三種方法的區間重疊之處，就是比較有把握的價位。買進之後，也會給你兩段停利價、移動停利與停損，知道什麼時候該走。"
          >
            <Link href="/register" className="mt-8 inline-block text-sm text-accent hover:underline">
              註冊後查看任一檔股票的進出場價評估
            </Link>
          </SectionIntro>

          <figure className="rounded-md border border-border bg-background p-6">
            <figcaption className="mb-5 flex items-baseline justify-between text-xs text-muted">
              <span>三種估價法的價格區間</span>
              <span>範例示意</span>
            </figcaption>
            <div className="relative space-y-6">
              {METHODS.map((m) => (
                <div key={m.name}>
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium">{m.name}</span>
                    <span className="text-[11px] text-muted">{m.basis}</span>
                  </div>
                  <div className="relative h-2 rounded-sm bg-surface-2">
                    <div
                      className="absolute inset-y-0 rounded-sm bg-gradient-to-r from-down/70 via-accent/60 to-up/70"
                      style={{ left: `${m.low}%`, width: `${m.high - m.low}%` }}
                    />
                    <span className="absolute -top-1 h-4 w-px bg-foreground/60" style={{ left: `${m.mid}%` }} aria-hidden />
                  </div>
                </div>
              ))}
              {/* 現價標線 */}
              <div className="pointer-events-none absolute -bottom-3 top-7" style={{ left: `${PRICE_AT}%` }} aria-hidden>
                <div className="h-full w-px border-l border-dashed border-foreground/50" />
              </div>
            </div>
            <div className="relative mt-8 flex justify-between text-[11px] text-muted">
              <span>便宜</span>
              <span className="absolute -translate-x-1/2 text-foreground" style={{ left: `${PRICE_AT}%` }}>
                現價
              </span>
              <span>昂貴</span>
            </div>
          </figure>
        </div>
      </section>

      {/* ─────────── 本週觀察族群（即時） ─────────── */}
      <section className="mx-auto max-w-6xl px-4 py-24">
        <SectionIntro
          eyebrow="THIS WEEK"
          title="本週觀察族群"
          text="每週從動能、法人布局、營收成長三種角度，各挑出一個值得觀察的族群，以下是系統最新的實際結果。"
        />
        <div className="mt-12">
          <Suspense fallback={<WeeklySectorsFallback />}>
            <WeeklySectors />
          </Suspense>
        </div>
      </section>

      {/* ─────────── 使用流程 ─────────── */}
      <section className="border-t border-border bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-24">
          <SectionIntro eyebrow="HOW IT WORKS" title="三個步驟開始使用" />
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="border-t border-foreground/80 pt-5">
                <p className="tabular text-xs text-muted">STEP {i + 1}</p>
                <h3 className="mt-2 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-7 text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ─────────── 註冊 ─────────── */}
      <section className="grid-lines bg-nav text-nav-fg">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-4 py-20 md:flex-row md:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">開始建立你的觀察清單</h2>
            <p className="mt-3 text-sm text-nav-muted">免費註冊，所有分析與關注功能立即可用。</p>
          </div>
          <Suspense fallback={<HeroActionsFallback />}>
            <HeroActions />
          </Suspense>
        </div>
      </section>
    </div>
  );
}

function SectionIntro({
  eyebrow,
  title,
  text,
  children,
}: {
  eyebrow: string;
  title: string;
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs tracking-[0.25em] text-gold">{eyebrow}</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h2>
      {text && <p className="mt-4 text-[15px] leading-8 text-muted">{text}</p>}
      {children}
    </div>
  );
}
