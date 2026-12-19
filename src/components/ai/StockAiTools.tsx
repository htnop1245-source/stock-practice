"use client";

import { useState } from "react";
import { ToolPanel, ToolTabs, type ToolKey } from "./AiTools";

/** 個股頁的 AI 工具：四個按鈕切換研究報告、問答、新聞摘要、到價通知 */
export default function StockAiTools({ code, name, hasAi, hasNotify }: { code: string; name: string; hasAi: boolean; hasNotify: boolean }) {
  const [tool, setTool] = useState<ToolKey>("report");
  return (
    <div className="space-y-5">
      <ToolTabs tool={tool} onChange={setTool} hasAi={hasAi} hasNotify={hasNotify} />
      <ToolPanel tool={tool} code={code} name={name} hasAi={hasAi} hasNotify={hasNotify} />
    </div>
  );
}
