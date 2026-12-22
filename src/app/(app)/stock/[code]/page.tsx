import Link from "next/link";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/ui";
import {
  ChipSection,
  EntrySection,
  FundamentalSection,
  HeaderSection,
  HeaderSkeleton,
  NewsSection,
  TechnicalSection,
  VerdictSection,
  AiSection,
  BrokerSection,
} from "./sections";

const SLOW_HINT =
  "第一次查詢這檔股票時需要從 FinMind 取得多年歷史資料，約需數秒；若 FinMind 額度用完會改用證交所資料（較慢）。之後會從 MongoDB 快取讀取。";

export default function StockPage({ params }: PageProps<"/stock/[code]">) {
  const code = params.then((p) => decodeURIComponent(p.code).toUpperCase());
  return (
    <div className="space-y-5">
      <nav className="text-sm">
        <Link href="/screener" className="text-muted hover:text-foreground">
          ← 回到選股列表
        </Link>
      </nav>

      <Suspense fallback={<HeaderSkeleton />}>
        <HeaderSection code={code} />
      </Suspense>

      <nav aria-label="分析區塊" className="flex flex-wrap gap-2 text-sm">
        {[
          ["#summary", "綜合建議"],
          ["#foreign", "外資報告"],
          ["#ai", "AI 工具"],
          ["#entry", "進出場價"],
          ["#technical", "技術面"],
          ["#fundamental", "基本面"],
          ["#chips", "籌碼面"],
          ["#brokers", "券商分點"],
          ["#news", "新聞"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="rounded-md border border-border bg-surface px-3 py-1 text-muted transition-colors hover:border-border-strong hover:text-foreground">
            {label}
          </a>
        ))}
      </nav>

      <Suspense fallback={<SectionSkeleton title="綜合建議" message={SLOW_HINT} />}>
        <VerdictSection code={code} />
      </Suspense>

      <Suspense fallback={<SectionSkeleton title="AI 工具" />}>
        <AiSection code={code} />
      </Suspense>

      <Suspense fallback={<SectionSkeleton title="進出場價評估" message={SLOW_HINT} />}>
        <EntrySection code={code} />
      </Suspense>

      <Suspense fallback={<SectionSkeleton title="技術面" message={SLOW_HINT} />}>
        <TechnicalSection code={code} />
      </Suspense>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Suspense fallback={<SectionSkeleton title="基本面" />}>
          <FundamentalSection code={code} />
        </Suspense>
        <Suspense fallback={<SectionSkeleton title="籌碼面" message={SLOW_HINT} />}>
          <ChipSection code={code} />
        </Suspense>
      </div>

      <Suspense fallback={<SectionSkeleton title="券商分點進出" />}>
        <BrokerSection code={code} />
      </Suspense>

      <Suspense fallback={<SectionSkeleton title="相關新聞" />}>
        <NewsSection code={code} />
      </Suspense>
    </div>
  );
}
