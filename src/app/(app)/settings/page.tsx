import type { Metadata } from "next";
import { Suspense } from "react";
import SettingsView from "@/components/SettingsView";
import { SectionSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { getIntegrationStatus } from "@/lib/integrations";

export const metadata: Metadata = {
  title: "設定｜台股分析網",
};

async function Settings() {
  const user = await requireUser();
  const status = await getIntegrationStatus(user.id);
  return <SettingsView ai={status.ai} notify={status.notify} />;
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">設定</h1>
        <p className="mt-1 text-sm text-muted">
          AI 研究報告、AI 問答、新聞摘要與到價通知，使用你自己的 API key 與通知管道；設定完成後即可在個股頁使用。
        </p>
      </div>
      <Suspense fallback={<SectionSkeleton title="AI API key" />}>
        <Settings />
      </Suspense>
    </div>
  );
}
