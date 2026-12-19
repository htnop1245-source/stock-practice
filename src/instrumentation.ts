// 伺服器啟動時在背景預先產生首頁需要的資料（全市場行情與本週觀察族群），
// 讓第一位使用者進站時不必等外部 API。不 await：不拖慢伺服器啟動。
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getSectorReport } = await import("@/lib/analysis/sectors");
  void getSectorReport().catch((error) => {
    console.warn("[warmup] 預先產生族群報告失敗：", error instanceof Error ? error.message : error);
  });
}
