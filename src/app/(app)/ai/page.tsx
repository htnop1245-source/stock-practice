import type { Metadata } from "next";
import { Suspense } from "react";
import AiTools from "@/components/ai/AiTools";
import { SectionSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { getIntegrationStatus } from "@/lib/integrations";

export const metadata: Metadata = {
  title: "AI 工具｜台股分析網",
};

async function Tools() {
  const user = await requireUser();
  const { ai, notify } = await getIntegrationStatus(user.id);
  const aiLabel = ai ? `${ai.provider === "claude" ? "Claude" : "Gemini"} · ${ai.model}（金鑰 ${ai.keyHint}）` : null;
  return <AiTools hasAi={ai !== null} hasNotify={notify !== null} aiLabel={aiLabel} />;
}

export default function AiToolsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">AI 工具</h1>
        <p className="mt-1 text-sm text-muted">
          選一檔股票，再按下要使用的工具。AI 功能使用你自己的 API key，到價通知使用你自己的 Telegram / Discord。
        </p>
      </div>
      <Suspense fallback={<SectionSkeleton title="AI 工具" />}>
        <Tools />
      </Suspense>
    </div>
  );
}
