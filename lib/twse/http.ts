// 對外部公開資料的 HTTP 請求工具：逾時、節流、重試。
//
// 證交所網站（www.twse.com.tw）若短時間內請求太多，會暫時封鎖 IP，
// 所以同一個主機的請求會排隊並保持最小間隔。

const MIN_INTERVAL_MS: Record<string, number> = {
  "www.twse.com.tw": 1200,
  "openapi.twse.com.tw": 200,
  "opendata.tdcc.com.tw": 500,
  "api.finmindtrade.com": 250,
  "tw.stock.yahoo.com": 500,
  "www.tpex.org.tw": 600,
  "news.google.com": 1000,
  "mis.twse.com.tw": 500,
  "mis.taifex.com.tw": 500,
  "fubon-ebrokerdj.fbs.com.tw": 600,
};

/** 4xx 錯誤（例如額度用完、參數錯誤）重試也沒用，直接拋出 */
export class HttpClientError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: string,
  ) {
    super(message);
  }
}

const globalForHttp = globalThis as typeof globalThis & {
  _hostQueues?: Map<string, Promise<unknown>>;
};
const hostQueues = (globalForHttp._hostQueues ??= new Map());

function schedule<T>(host: string, task: () => Promise<T>): Promise<T> {
  const interval = MIN_INTERVAL_MS[host] ?? 300;
  const previous = hostQueues.get(host) ?? Promise.resolve();
  const run = previous.then(task, task);
  // 下一個請求要等這個完成後再隔 interval 毫秒
  hostQueues.set(
    host,
    run.then(
      () => sleep(interval),
      () => sleep(interval),
    ),
  );
  return run;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type FetchOptions = {
  timeoutMs?: number;
  headers?: Record<string, string>;
  method?: "GET" | "POST";
  body?: string;
  /** 回應的文字編碼，預設 utf-8（部分台灣網站為 big5） */
  encoding?: string;
  /** 不排入主機佇列（呼叫端自行控制同時請求數） */
  skipQueue?: boolean;
};

async function rawFetch(url: string, { timeoutMs = 30_000, headers = {}, method = "GET", body: payload, encoding }: FetchOptions): Promise<string> {
  const res = await fetch(url, {
    method,
    body: payload,
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "User-Agent": "Mozilla/5.0 (stock-practice)", Accept: "*/*", ...headers },
    cache: "no-store",
  });
  const body = encoding ? new TextDecoder(encoding).decode(await res.arrayBuffer()) : await res.text();
  if (res.status >= 400 && res.status < 500) {
    throw new HttpClientError(`HTTP ${res.status} ${new URL(url).pathname}`, res.status, body.slice(0, 500));
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} ${new URL(url).pathname}`);
  return body;
}

export async function fetchText(url: string, options: FetchOptions | number = {}): Promise<string> {
  const opts = typeof options === "number" ? { timeoutMs: options } : options;
  const host = new URL(url).host;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await (opts.skipQueue ? rawFetch(url, opts) : schedule(host, () => rawFetch(url, opts)));
    } catch (error) {
      lastError = error;
      if (error instanceof HttpClientError) break;
    }
  }
  throw lastError;
}

export async function fetchJson<T>(url: string, options: FetchOptions | number = {}): Promise<T> {
  const text = await fetchText(url, options);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`回應不是 JSON：${url}`);
  }
}
