// AI 服務呼叫：使用「使用者自己的」API key
// - Claude：官方 SDK（@anthropic-ai/sdk）
// - Gemini：Google Generative Language REST API
//
// 金鑰只在伺服器端解密後使用，不會傳回瀏覽器。

import Anthropic from "@anthropic-ai/sdk";

export type AiProvider = "gemini" | "claude";
export type AiConfig = { provider: AiProvider; model: string; apiKey: string };
export type ChatTurn = { role: "user" | "assistant"; content: string };

/** 給使用者看的錯誤（訊息可直接顯示） */
export class AiError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

export const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5（最佳品質，預設）" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5（速度與品質平衡）" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5（最省費用）" },
] as const;

const PROVIDER_NAME: Record<AiProvider, string> = { gemini: "Gemini", claude: "Claude" };

// ───────────────────────── Claude ─────────────────────────

function claudeClient(apiKey: string) {
  return new Anthropic({ apiKey, maxRetries: 1, timeout: 180_000 });
}

function claudeError(error: unknown): AiError {
  if (error instanceof Anthropic.AuthenticationError) return new AiError("Claude API key 無效或已被撤銷，請到設定頁重新設定", 400);
  if (error instanceof Anthropic.PermissionDeniedError) return new AiError("這組 Claude API key 沒有使用此模型的權限", 400);
  if (error instanceof Anthropic.NotFoundError) return new AiError("找不到指定的 Claude 模型，請到設定頁改選其他模型", 400);
  if (error instanceof Anthropic.RateLimitError) return new AiError("Claude API 請求太頻繁或額度已用完，請稍後再試", 429);
  if (error instanceof Anthropic.BadRequestError) return new AiError(`Claude API 拒絕這次請求：${error.message}`, 400);
  if (error instanceof Anthropic.APIConnectionError) return new AiError("無法連線到 Claude API，請稍後再試", 502);
  if (error instanceof Anthropic.APIError) return new AiError(`Claude API 暫時無法使用（HTTP ${error.status ?? "?"}），請稍後再試`, 502);
  return new AiError(error instanceof Error ? error.message : String(error));
}

async function claudeGenerate(cfg: AiConfig, system: string, messages: ChatTurn[], effort: "low" | "medium") {
  const client = claudeClient(cfg.apiKey);
  // Opus 5.5 / Sonnet 5.5 開啟伺服器端備援：安全機制拒答時由 API 自動改用備援模型完成
  const withFallback = cfg.model === "claude-opus-5-5" || cfg.model === "claude-sonnet-5-5";
  let response;
  try {
    response = await client.beta.messages.create({
      model: cfg.model,
      max_tokens: 16000,
      system,
      messages,
      output_config: { effort },
      ...(withFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
  } catch (error) {
    throw claudeError(error);
  }
  if (response.stop_reason === "refusal") throw new AiError("Claude 拒絕回答這個問題，請換個問法", 422);
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!text) throw new AiError("Claude 沒有回傳內容，請再試一次");
  return text;
}

async function claudeVerify(apiKey: string, model: string) {
  try {
    await claudeClient(apiKey).models.retrieve(model);
  } catch (error) {
    throw claudeError(error);
  }
  return { model, options: CLAUDE_MODELS.map((m) => m.id) as string[] };
}

// ───────────────────────── Gemini ─────────────────────────

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";

async function geminiFetch<T>(path: string, apiKey: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${GEMINI}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { "x-goog-api-key": apiKey, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(180_000),
      cache: "no-store",
    });
  } catch {
    throw new AiError("無法連線到 Gemini API，請稍後再試");
  }
  if (!res.ok) {
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new AiError("Gemini API key 無效、未啟用 Generative Language API，或沒有此模型的權限", 400);
    }
    if (res.status === 404) throw new AiError("找不到指定的 Gemini 模型，請到設定頁重新驗證金鑰", 400);
    if (res.status === 429) throw new AiError("Gemini API 請求太頻繁或免費額度已用完，請稍後再試", 429);
    if (res.status === 503) throw new AiError("Gemini 這個模型目前使用量過高，請稍後再試，或到設定頁改選其他模型", 503);
    throw new AiError(`Gemini API 暫時無法使用（HTTP ${res.status}），請稍後再試`);
  }
  return (await res.json()) as T;
}

type GeminiModel = { name: string; supportedGenerationMethods?: string[] };

/**
 * 只提供一般文字用的 Flash / Pro 正式版（例如 gemini-3.8-flash、gemini-2.5-pro），
 * 排除語音、圖片、預覽版與代號模型；預設選最新的一般 Flash（速度快、免費額度較多）。
 */
function pickGeminiModels(models: GeminiModel[]) {
  const names = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""));
  const re = /^gemini-(\d+(?:\.\d+)?)-(flash|pro)(-lite)?$/;
  const rank = (n: string) => {
    const m = n.match(re)!;
    // 一般 Flash 最優先，其次 Pro，再來 Flash-Lite；同類型取版本較新者
    const family = m[2] === "flash" && !m[3] ? 3 : m[2] === "pro" ? 2 : 1;
    return family * 1000 + Number(m[1]) * 10;
  };
  return [...new Set(names.filter((n) => re.test(n)))].sort((a, b) => rank(b) - rank(a));
}

async function geminiVerify(apiKey: string, preferred?: string) {
  const res = await geminiFetch<{ models?: GeminiModel[] }>("models?pageSize=200", apiKey);
  const options = pickGeminiModels(res.models ?? []);
  if (!options.length) throw new AiError("這組 Gemini API key 沒有可用的文字模型", 400);
  const model = preferred && options.includes(preferred) ? preferred : options[0];
  return { model, options: options.slice(0, 20) };
}

async function geminiGenerate(cfg: AiConfig, system: string, messages: ChatTurn[]) {
  type Res = {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  };
  const res = await geminiFetch<Res>(`models/${encodeURIComponent(cfg.model)}:generateContent`, cfg.apiKey, {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    generationConfig: { maxOutputTokens: 16000 },
  });
  if (res.promptFeedback?.blockReason) throw new AiError("Gemini 拒絕回答這個問題，請換個問法", 422);
  const cand = res.candidates?.[0];
  const text = (cand?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) {
    if (cand?.finishReason === "SAFETY") throw new AiError("Gemini 拒絕回答這個問題，請換個問法", 422);
    throw new AiError("Gemini 沒有回傳內容，請再試一次");
  }
  return text;
}

// ───────────────────────── 對外介面 ─────────────────────────

/** 驗證金鑰並決定使用的模型；失敗時丟出 AiError */
export async function verifyAiKey(provider: AiProvider, apiKey: string, preferredModel?: string) {
  if (provider === "claude") {
    const model = CLAUDE_MODELS.some((m) => m.id === preferredModel) ? preferredModel! : CLAUDE_MODELS[0].id;
    return claudeVerify(apiKey, model);
  }
  return geminiVerify(apiKey, preferredModel);
}

/** 產生回覆。effort：low 用於問答等短回覆，medium 用於報告 */
export async function generateText(
  cfg: AiConfig,
  system: string,
  messages: ChatTurn[],
  effort: "low" | "medium" = "medium",
): Promise<string> {
  return cfg.provider === "claude" ? claudeGenerate(cfg, system, messages, effort) : geminiGenerate(cfg, system, messages);
}

export function providerName(p: AiProvider) {
  return PROVIDER_NAME[p];
}
