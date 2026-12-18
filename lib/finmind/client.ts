// FinMind API（https://finmindtrade.com）用戶端
//
// - token 從環境變數 FINMIND_TOKEN 讀取，以 `Authorization: Bearer <token>` 傳送
// - 沒有 token 也能呼叫，但額度較低（官方：未註冊 300 次/小時，註冊會員 600 次/小時）
// - 額度用完時回傳 HTTP 402

import { fetchJson, HttpClientError } from "@/lib/twse/http";

const BASE = "https://api.finmindtrade.com/api/v4/data";

export class FinMindError extends Error {}

type Envelope<T> = { msg: string; status: number; data: T[] };

/** 讀取 token（接受 FINMIND_TOKEN 或 finmind_token） */
function getToken(): string | undefined {
  return (process.env.FINMIND_TOKEN ?? process.env.finmind_token)?.trim() || undefined;
}

export function hasFinMindToken(): boolean {
  return Boolean(getToken());
}

export async function finmind<T>(
  dataset: string,
  params: { dataId?: string; startDate?: string; endDate?: string } = {},
): Promise<T[]> {
  const url = new URL(BASE);
  url.searchParams.set("dataset", dataset);
  if (params.dataId) url.searchParams.set("data_id", params.dataId);
  if (params.startDate) url.searchParams.set("start_date", params.startDate);
  if (params.endDate) url.searchParams.set("end_date", params.endDate);

  const token = getToken();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

  let res: Envelope<T>;
  try {
    res = await fetchJson<Envelope<T>>(url.toString(), { headers, timeoutMs: 45_000 });
  } catch (error) {
    if (error instanceof HttpClientError) {
      if (error.status === 402) throw new FinMindError("FinMind 每小時請求額度已用完，請稍後再試");
      if (error.status === 401 || error.status === 403)
        throw new FinMindError("FinMind token 無效或已過期，請確認 .env.local 的 FINMIND_TOKEN");
      throw new FinMindError(`FinMind 請求失敗（HTTP ${error.status}）`);
    }
    throw error;
  }
  if (res.status !== 200) throw new FinMindError(`FinMind 回應錯誤：${res.msg}`);
  return res.data ?? [];
}
