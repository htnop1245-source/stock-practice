import { Suspense } from "react";

const POINTS = [
  ["三面向評分", "基本面、技術面、籌碼面各自評分，再加上新聞面多空"],
  ["進出場價", "三種估價法算進場價，並給停利、移動停利與停損"],
  ["關注與到價", "訂閱個股並設定目標價，股價跌到目標價時標示出來"],
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl px-4 py-8 sm:py-14 lg:grid-cols-[1.1fr_1fr]">
      {/* 品牌區：大螢幕才顯示 */}
      <aside className="grid-lines relative hidden flex-col justify-between overflow-hidden rounded-l-md bg-nav p-10 text-nav-fg lg:flex">
        <div>
          <p className="text-xs tracking-[0.2em] text-gold">TAIWAN EQUITY RESEARCH</p>
          <p className="mt-4 text-2xl font-semibold leading-snug">
            用資料做功課，
            <br />
            再決定進場價位。
          </p>
        </div>
        <dl className="space-y-5">
          {POINTS.map(([title, text]) => (
            <div key={title} className="border-l border-gold/60 pl-4">
              <dt className="text-sm font-medium">{title}</dt>
              <dd className="mt-0.5 text-xs leading-relaxed text-nav-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[11px] text-nav-muted">資料來源：證交所・櫃買中心・期交所・公開資訊觀測站・集保結算所</p>
      </aside>

      <div className="rounded-md border border-border bg-surface p-6 sm:p-10 lg:rounded-l-none lg:border-l-0">
        {/* 表單讀取網址參數（登入後要回到的頁面），需要放在 Suspense 中 */}
        <Suspense fallback={<div className="h-80 animate-pulse rounded-lg bg-surface-2" />}>{children}</Suspense>
      </div>
    </div>
  );
}
