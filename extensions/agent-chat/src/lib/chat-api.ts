import {
  type ChatConfig,
  type TokenUsage,
  completionURL,
  missingApiKey,
  modelId,
  requestParameters,
} from "./model.ts";

export type Message = {
  role: "system" | "user" | "assistant";
  content: string;
};
export type StreamEvent =
  | { type: "delta"; content: string; reasoning: string }
  | { type: "usage"; usage: TokenUsage };

type CompletionChunk = {
  error?: { message?: string } | string;
  choices?: {
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      reasoning?: string | null;
    };
    finish_reason?: string | null;
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    prompt_cache_hit_tokens?: number;
  } | null;
};

// HTTP chunks are not SSE event boundaries; preserve incomplete UTF-8 and lines.
async function* readEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done
        ? `${decoder.decode()}\n\n`
        : decoder.decode(value, { stream: true });
      let match: RegExpExecArray | null;
      while ((match = /\r\n|\r|\n/.exec(buffer))) {
        if (!done && match[0] === "\r" && match.index === buffer.length - 1)
          break;
        const line = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        if (line === "") {
          if (data.length > 0) yield data.join("\n");
          data = [];
        } else if (line === "data" || line.startsWith("data:")) {
          data.push(line === "data" ? "" : line.slice(5).replace(/^ /, ""));
        }
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function errorMessage(error: CompletionChunk["error"]): string | undefined {
  const message = typeof error === "string" ? error : error?.message;
  return typeof message === "string" ? message : undefined;
}

function safeErrorText(message: string, apiKey?: string): string {
  const key = apiKey?.trim();
  return (key ? message.replaceAll(key, "[redacted]") : message).slice(0, 500);
}

async function readErrorBody(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (text.length < 4096) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function tokenCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function parseUsage(raw: CompletionChunk["usage"]): TokenUsage | undefined {
  if (!tokenCount(raw?.prompt_tokens) || !tokenCount(raw?.completion_tokens))
    return undefined;
  const cached =
    raw.prompt_tokens_details?.cached_tokens ?? raw.prompt_cache_hit_tokens;
  return {
    input: raw.prompt_tokens,
    output: raw.completion_tokens,
    total: tokenCount(raw.total_tokens)
      ? raw.total_tokens
      : raw.prompt_tokens + raw.completion_tokens,
    ...(tokenCount(cached) && cached <= raw.prompt_tokens
      ? { cachedInput: cached }
      : {}),
  };
}

export async function* streamChat(
  config: ChatConfig,
  messages: Message[],
  signal: AbortSignal,
  request: typeof fetch = fetch,
): AsyncGenerator<StreamEvent> {
  signal.throwIfAborted();
  const keyError = missingApiKey(config);
  if (keyError) throw new Error(keyError);
  const parameters = requestParameters(config);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (config.apiKey?.trim())
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  const response = await request(completionURL(config.endpoint), {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: modelId(config),
      messages,
      stream: true,
      ...parameters,
    }),
    signal,
    redirect: "error",
  });

  if (!response.ok) {
    const text = await readErrorBody(response);
    let detail = text;
    try {
      detail =
        errorMessage((JSON.parse(text) as CompletionChunk).error) ?? text;
    } catch {
      /* Plain-text gateway error. */
    }
    const usageHint =
      config.includeUsage &&
      [400, 422].includes(response.status) &&
      /stream_options|include_usage/i.test(detail)
        ? " Disable Request Token Usage for this model profile if the endpoint does not support it."
        : "";
    throw new Error(
      `HTTP ${response.status}: ${safeErrorText(detail, config.apiKey) || response.statusText}${usageHint}`,
    );
  }
  if (!response.body)
    throw new Error("The endpoint returned an empty response.");
  if (
    !response.headers
      .get("content-type")
      ?.toLowerCase()
      .includes("text/event-stream")
  ) {
    await response.body.cancel();
    throw new Error(
      "The endpoint did not return an SSE stream. Check the endpoint and model configuration.",
    );
  }

  let finishReason: string | undefined;
  let done = false;
  for await (const event of readEvents(response.body)) {
    signal.throwIfAborted();
    if (event.trim() === "[DONE]") {
      done = true;
      break;
    }
    if (!event.trim()) continue;
    let chunk: CompletionChunk;
    try {
      chunk = JSON.parse(event) as CompletionChunk;
      if (typeof chunk !== "object" || !chunk || Array.isArray(chunk))
        throw new Error();
    } catch {
      throw new Error("The endpoint returned an invalid streaming event.");
    }
    if (chunk.error)
      throw new Error(
        safeErrorText(
          errorMessage(chunk.error) || "The model reported a streaming error.",
          config.apiKey,
        ),
      );
    const usage = parseUsage(chunk.usage);
    if (usage) yield { type: "usage", usage };
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    const content = choice.delta?.content ?? "";
    const reasoning =
      choice.delta?.reasoning_content ?? choice.delta?.reasoning ?? "";
    if (typeof content !== "string" || typeof reasoning !== "string")
      throw new Error("The model returned an unsupported streaming delta.");
    if (content || reasoning) yield { type: "delta", content, reasoning };
    if (choice.finish_reason) finishReason = choice.finish_reason;
  }
  signal.throwIfAborted();
  if (finishReason === "length")
    throw new Error("The model reached its output token limit.");
  if (finishReason && finishReason !== "stop")
    throw new Error(`Model stopped: ${finishReason}`);
  if (!done && !finishReason)
    throw new Error("The response stream ended before the model finished.");
}
