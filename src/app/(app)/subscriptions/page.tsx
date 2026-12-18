import type { Metadata } from "next";
import SubscriptionsView from "@/components/SubscriptionsView";

export const metadata: Metadata = {
  title: "我的訂閱｜台股進場價評估",
};

export default function SubscriptionsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">我的訂閱</h1>
        <p className="mt-1 text-sm text-muted">
          追蹤有興趣的股票：記錄訂閱時的價格、設定目標進場價與備註，股價跌到目標價時會標示出來。
        </p>
      </div>
      <SubscriptionsView />
    </div>
  );
}
