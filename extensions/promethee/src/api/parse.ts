import { MALFORMED_MESSAGE, isNotesDisabled } from "./errors";
import { asRecord } from "./objects";
import type { HistoryWindow } from "./types";

export interface ParsedToolSuccess {
  ok: true;
  data: unknown;
  text?: string;
}

export interface ParsedToolFailure {
  ok: false;
  reason: "malformed" | "tool_error";
  message: string;
  data?: unknown;
  text?: string;
}

export type ParsedToolResult = ParsedToolSuccess | ParsedToolFailure;

/**
 * Accepts a JSON-RPC envelope, a tool result, structuredContent, or JSON embedded in text.
 * Never throws. Unexpected payloads become a malformed result.
 */
export function parseToolResult(input: unknown): ParsedToolResult {
  try {
    const unwrapped = unwrapRpc(input);
    if (!unwrapped.ok) return unwrapped.failure;

    const result = unwrapped.value;
    if (result == null) {
      return { ok: false, reason: "malformed", message: MALFORMED_MESSAGE };
    }
    if (typeof result !== "object") {
      return { ok: true, data: { message: String(result) }, text: String(result) };
    }

    const record = result as Record<string, unknown>;
    const isError = record.isError === true || record.is_error === true;
    const text = readTextContent(record.content);
    const structured = coerceStructured(record.structuredContent ?? record.structured_content);
    const fromText = text ? parseJsonFromText(text) : undefined;
    const data = preferData(structured, fromText);

    if (isError) {
      const message = toolErrorMessage(text, data);
      return { ok: false, reason: "tool_error", message, data, text };
    }

    if (data !== undefined) return { ok: true, data, text };
    if (text) return { ok: true, data: { message: text }, text };

    if (!("content" in record) && !("structuredContent" in record) && !("structured_content" in record)) {
      return { ok: true, data: record };
    }

    return { ok: false, reason: "malformed", message: MALFORMED_MESSAGE };
  } catch {
    return { ok: false, reason: "malformed", message: MALFORMED_MESSAGE };
  }
}

export function readHistory(value: unknown): HistoryWindow {
  const record = asRecord(value);
  if (!record) return {};
  const start = record.window_start_ms ?? record.windowStartMs;
  const locked = record.locked_before_window ?? record.lockedBeforeWindow;
  return {
    windowStartMs: typeof start === "number" && Number.isFinite(start) ? start : undefined,
    lockedBeforeWindow: locked === true,
  };
}

export function historyNotice(history: HistoryWindow, formatStart: (ms: number) => string): string | undefined {
  if (!history.lockedBeforeWindow && history.windowStartMs == null) return undefined;
  if (history.windowStartMs != null) {
    return `History is limited by your Promethee plan. Results start on ${formatStart(history.windowStartMs)}.`;
  }
  return "History is limited by your Promethee plan. Older results are hidden.";
}

export function parseJsonFromText(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? trimmed).trim();
  const direct = tryParseJson(candidate);
  if (direct !== undefined) return direct;
  const embedded = extractEmbeddedJson(candidate);
  if (!embedded) return undefined;
  return tryParseJson(embedded);
}

export function resourceMetadataUrl(header: string | null | undefined): string | undefined {
  if (!header) return undefined;
  const quoted = header.match(/resource_metadata="([^"]+)"/i);
  if (quoted?.[1]) return quoted[1];
  const bare = header.match(/resource_metadata=([^,\s]+)/i);
  return bare?.[1];
}

function unwrapRpc(input: unknown): { ok: true; value: unknown } | { ok: false; failure: ParsedToolFailure } {
  const record = asRecord(input);
  if (!record) return { ok: true, value: input };
  if ("error" in record && record.error) {
    const errorRecord = asRecord(record.error);
    const message =
      (errorRecord && typeof errorRecord.message === "string" && errorRecord.message) ||
      (typeof record.error === "string" ? record.error : MALFORMED_MESSAGE);
    return { ok: false, failure: { ok: false, reason: "tool_error", message } };
  }
  if ("result" in record) return { ok: true, value: record.result };
  return { ok: true, value: input };
}

function readTextContent(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const parts: string[] = [];
  for (const block of content) {
    const record = asRecord(block);
    if (!record) {
      if (typeof block === "string") parts.push(block);
      continue;
    }
    if (typeof record.text === "string") parts.push(record.text);
    else if (typeof record.json === "object" && record.json) {
      try {
        parts.push(JSON.stringify(record.json));
      } catch {
        // Ignore blocks that cannot be serialized.
      }
    }
  }
  const text = parts.join("\n").trim();
  return text || undefined;
}

function coerceStructured(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return parseJsonFromText(value) ?? value;
}

function preferData(structured: unknown, fromText: unknown): unknown {
  if (isPlainObject(structured) && isPlainObject(fromText)) {
    return { ...fromText, ...structured };
  }
  if (structured !== undefined && structured !== null) return structured;
  return fromText;
}

function toolErrorMessage(text: string | undefined, data: unknown): string {
  const fromData = asRecord(data);
  const dataMessage = fromData && typeof fromData.message === "string" ? fromData.message : undefined;
  const message = text || dataMessage || "Promethee could not complete that request.";
  if (isNotesDisabled(message)) {
    return "Notes are turned off in Promethee. Turn notes on in the app, then try again.";
  }
  return message;
}

function tryParseJson(value: string): unknown {
  if (!value) return undefined;
  const start = value.trimStart();
  if (!start.startsWith("{") && !start.startsWith("[")) return undefined;
  try {
    return JSON.parse(start) as unknown;
  } catch {
    return undefined;
  }
}

function extractEmbeddedJson(value: string): string | undefined {
  const objectAt = value.indexOf("{");
  const arrayAt = value.indexOf("[");
  const starts = [objectAt, arrayAt].filter((index) => index >= 0);
  if (!starts.length) return undefined;
  const start = Math.min(...starts);
  const opener = value[start];
  const closer = opener === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < value.length; index += 1) {
    const char = value[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === opener) depth += 1;
    else if (char === closer) {
      depth -= 1;
      if (depth === 0) return value.slice(start, index + 1);
    }
  }
  return undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
