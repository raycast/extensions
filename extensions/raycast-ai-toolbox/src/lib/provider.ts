// OpenAI-compatible chat provider over native fetch (no SDK).
// Works with DeepSeek and any endpoint that mirrors the /chat/completions schema.

import { ChatMessage } from "../types";
import { completionUrl, modelsUrl } from "./url";
import { readSSE } from "./sse";
import { combineSignals, timeoutSignal } from "./signals";

export interface ProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature?: number;
  timeoutMs: number;
}

export interface StreamHandlers {
  onContent: (text: string) => void;
  onReasoning: (text: string) => void;
}

/** Error carrying an optional HTTP status so the UI can explain the failure. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Map an HTTP status + body to a helpful, safe message (no secrets leaked). */
export function mapHttpError(status: number, body: string): ProviderError {
  let detail = "";
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string };
      message?: string;
    };
    detail = parsed.error?.message ?? parsed.message ?? "";
  } catch {
    // Some gateways return HTML instead of JSON; ignore parse failure.
  }
  const hint =
    status === 400
      ? "请求格式有误，请检查模型 ID 与参数。"
      : status === 401
        ? "鉴权失败，请检查 API Key。"
        : status === 403
          ? "无权限访问该模型，请检查账户权限或余额。"
          : status === 404
            ? "接口或模型不存在，请检查 Base URL（是否包含 /v1）与 Model ID。"
            : status === 429
              ? "触发限流或额度耗尽，请稍后重试。"
              : status >= 500
                ? "服务端错误，请稍后重试。"
                : "请检查 Provider 与模型配置。";
  return new ProviderError(
    `Provider 返回 HTTP ${status}。${detail ? ` ${detail}` : ""} ${hint}`,
    status,
  );
}

function buildHeaders(cfg: ProviderConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  const key = cfg.apiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  return headers;
}

/**
 * Stream a chat completion. Honors user cancellation and timeout via
 * `AbortSignal.any([user, timeout])`. Handles both `text/event-stream`
 * responses and (some) non-streaming `application/json` fallbacks.
 */
export async function streamChatCompletion(
  cfg: ProviderConfig,
  messages: ChatMessage[],
  handlers: StreamHandlers,
  userSignal: AbortSignal,
): Promise<void> {
  if (!cfg.apiKey.trim()) {
    throw new ProviderError("缺少 API Key，请在配置中填写。");
  }
  if (!cfg.model.trim()) {
    throw new ProviderError("缺少 Model ID，请在配置中填写。");
  }

  const signal = combineSignals([userSignal, timeoutSignal(cfg.timeoutMs)]);

  const body: Record<string, unknown> = {
    model: cfg.model.trim(),
    messages,
    stream: true,
  };
  if (typeof cfg.temperature === "number") {
    body.temperature = cfg.temperature;
  }

  let response: Response;
  try {
    response = await fetch(completionUrl(cfg.baseUrl), {
      method: "POST",
      headers: buildHeaders(cfg),
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw signal.reason ?? error;
    throw new ProviderError(
      `无法连接到 Provider：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  if (!response.ok) {
    throw mapHttpError(response.status, await response.text());
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    // Non-streaming fallback.
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = payload.choices?.[0]?.message?.content;
    if (!text) throw new ProviderError("Provider 未返回任何文本。");
    handlers.onContent(text);
    return;
  }

  if (!response.body) {
    throw new ProviderError("Provider 返回了空的响应体。");
  }

  let sawContent = false;
  await readSSE(
    response.body,
    (delta) => {
      if (delta.content) {
        handlers.onContent(delta.content);
        sawContent = true;
      }
      if (delta.reasoning) handlers.onReasoning(delta.reasoning);
      if (delta.truncated && sawContent) {
        handlers.onContent("\n\n> 回答因达到输出长度上限被截断。");
      }
    },
    signal,
  );

  if (signal.aborted) {
    throw signal.reason ?? new Error("Request aborted.");
  }
}

export interface ModelOption {
  id: string;
  name: string;
}

/** Fetch the `/models` list for a base URL. Used optionally by the UI. */
export async function fetchModels(
  cfg: Pick<ProviderConfig, "apiKey" | "baseUrl">,
  userSignal: AbortSignal,
): Promise<ModelOption[]> {
  const headers: Record<string, string> = {};
  const key = cfg.apiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;

  let response: Response;
  try {
    response = await fetch(modelsUrl(cfg.baseUrl), {
      headers,
      signal: combineSignals([userSignal, timeoutSignal(15_000)]),
    });
  } catch (error) {
    if (userSignal.aborted) throw error;
    throw new ProviderError(
      `无法加载模型列表：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  if (!response.ok) {
    throw mapHttpError(response.status, await response.text());
  }
  const payload = (await response.json()) as {
    data?: Array<{ id?: string; name?: string }>;
  };
  const seen = new Set<string>();
  const models: ModelOption[] = [];
  for (const entry of payload.data ?? []) {
    const id = typeof entry.id === "string" ? entry.id.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, name: typeof entry.name === "string" ? entry.name : id });
  }
  models.sort((a, b) => a.name.localeCompare(b.name));
  return models;
}
