import { TextDecoder } from "node:util";
import { normalizeBaseUrl } from "../config/providers";
import type { ChatMessage, ModelRef } from "../types";
import { isRecord } from "./guards";

interface StreamChatCompletionOptions {
  modelRef: ModelRef;
  messages: ChatMessage[];
  signal?: AbortSignal;
  onDelta: (delta: string) => void;
  onUsage?: (tokens: number) => void;
}

export interface CompletionResult {
  text: string;
  /** Set when the model stopped before completing the answer or the stream ended without a terminator.
   *  The text can still be shown to the user, but it must not be treated as a complete result. */
  incompleteReason?: string;
}

export class ChatRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatRequestError";
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);

  if (!normalized) {
    throw new ChatRequestError("The model Base URL is empty");
  }

  return `${normalized}/chat/completions`;
}

export async function streamChatCompletion(options: StreamChatCompletionOptions): Promise<CompletionResult> {
  const { modelRef, messages, signal, onDelta, onUsage } = options;
  const url = buildChatCompletionsUrl(modelRef.baseUrl);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream, application/json",
  };

  if (modelRef.apiKey) {
    headers.Authorization = `Bearer ${modelRef.apiKey}`;
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: modelRef.modelId,
      messages,
      stream: true,
      stream_options: { include_usage: true },
    }),
    signal,
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    if ((response.status === 401 || response.status === 403) && !modelRef.apiKey) {
      throw new ChatRequestError(
        "No API Key configured for this address. Add one via Edit Model, or use a local gateway without a key.",
      );
    }
    throw new ChatRequestError(message);
  }

  if (!response.body) {
    throw new ChatRequestError("The model gateway returned no response body");
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream")) {
    return readNonStreamingResponse(response, onDelta, onUsage);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let received = "";
  let done = false;
  let sawDone = false;
  let sawExplicitStop = false;
  let incompleteReason: string | undefined;

  const processLine = async (line: string): Promise<boolean> => {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith("data:")) {
      return false;
    }

    const payload = trimmed.slice("data:".length).trim();
    if (!payload) {
      return false;
    }

    if (payload === "[DONE]") {
      sawDone = true;
      return true;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return false;
    }

    const streamError = extractStreamError(parsed);
    if (streamError) {
      throw new ChatRequestError(streamError);
    }

    // Deliver the final delta and usage before evaluating finish_reason, so a
    // truncated response still shows everything the model produced.
    const delta = extractContent(parsed);
    if (delta.length > 0) {
      received += delta;
      onDelta(delta);
    }

    const tokens = extractUsageTokens(parsed);
    if (tokens !== undefined) {
      onUsage?.(tokens);
    }

    const finishReason = extractFinishReason(parsed);
    if (finishReason === "stop") {
      sawExplicitStop = true;
    } else if (finishReason) {
      incompleteReason = `The model response was incomplete (finish_reason: ${finishReason})`;
    }

    return false;
  };

  try {
    while (!done) {
      const { value, done: readerDone } = await reader.read();
      if (readerDone) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (await processLine(line)) {
          done = true;
          break;
        }
      }
    }

    if (!done) {
      // Flush any trailing bytes held by the decoder (e.g. a split multi-byte character).
      buffer += decoder.decode();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (await processLine(line)) {
          done = true;
          break;
        }
      }
      if (!done && buffer.length > 0) {
        await processLine(buffer);
      }
    }

    // A clean close after an explicit stop is complete even if the gateway omits [DONE].
    if (!incompleteReason && !sawDone && !sawExplicitStop) {
      incompleteReason = "The model response was incomplete (stream ended without [DONE] or finish_reason: stop)";
    }

    return { text: received, incompleteReason };
  } finally {
    // Release the stream lock and connection even on early [DONE] or error.
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    reader.releaseLock();
  }
}

function extractStreamError(payload: unknown): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  if (isRecord(payload.error) && typeof payload.error.message === "string") {
    return payload.error.message;
  }
  if (typeof payload.error === "string") {
    return payload.error;
  }
  return undefined;
}

function extractContent(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.choices) || payload.choices.length === 0) {
    return "";
  }

  const first = payload.choices[0];
  if (!isRecord(first)) {
    return "";
  }

  const source = isRecord(first.delta) ? first.delta : isRecord(first.message) ? first.message : undefined;
  if (!source || typeof source.content !== "string") {
    return "";
  }

  return source.content;
}

function extractFinishReason(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.choices) || payload.choices.length === 0) {
    return undefined;
  }

  const first = payload.choices[0];
  return isRecord(first) && typeof first.finish_reason === "string" ? first.finish_reason : undefined;
}

function extractUsageTokens(payload: unknown): number | undefined {
  if (!isRecord(payload) || !isRecord(payload.usage)) {
    return undefined;
  }

  const total = payload.usage.total_tokens;
  return typeof total === "number" && Number.isFinite(total) ? total : undefined;
}

async function readNonStreamingResponse(
  response: Response,
  onDelta: (delta: string) => void,
  onUsage?: (tokens: number) => void,
): Promise<CompletionResult> {
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new ChatRequestError("The model gateway returned invalid JSON");
  }

  const content = extractContent(parsed);
  const tokens = extractUsageTokens(parsed);
  if (tokens !== undefined) {
    onUsage?.(tokens);
  }

  const finishReason = extractFinishReason(parsed);
  const incompleteReason =
    finishReason && finishReason !== "stop"
      ? `The model response was incomplete (finish_reason: ${finishReason})`
      : undefined;
  if (content.length === 0 && !incompleteReason) {
    throw new ChatRequestError("The model response contains no text content");
  }

  if (content.length > 0) {
    onDelta(content);
  }
  return { text: content, incompleteReason };
}

async function readErrorMessage(response: Response): Promise<string> {
  const raw = await response.text().catch(() => "");
  const parsed = parseJson(raw);

  if (isRecord(parsed) && isRecord(parsed.error) && typeof parsed.error.message === "string") {
    return parsed.error.message;
  }

  if (isRecord(parsed) && typeof parsed.message === "string") {
    return parsed.message;
  }

  return raw.trim().slice(0, 500) || `HTTP ${response.status}`;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
