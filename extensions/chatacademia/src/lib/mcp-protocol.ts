// Pure helpers for the MCP Streamable HTTP protocol (no Raycast imports, so
// they can be unit tested).

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id?: number | string | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

export type ToolCallResult = {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: unknown;
  isError?: boolean;
};

export type ErrorKind = "auth" | "plan" | "credits" | "rate-limit" | "input" | "unavailable" | "unknown";

export class ChatAcademiaError extends Error {
  readonly kind: ErrorKind;

  constructor(message: string, kind: ErrorKind) {
    super(message);
    this.name = "ChatAcademiaError";
    this.kind = kind;
  }
}

// The server answers either JSON or an SSE stream whose last `data:` line holds
// the JSON-RPC response.
export function parseRpcBody(text: string, contentType: string): JsonRpcResponse {
  let body = text.trim();
  if (contentType.includes("text/event-stream")) {
    const data = body
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    body = data[data.length - 1] ?? "";
  }
  if (!body) throw new ChatAcademiaError("ChatAcademia returned an empty response.", "unavailable");
  try {
    return JSON.parse(body) as JsonRpcResponse;
  } catch {
    throw new ChatAcademiaError("ChatAcademia returned an unexpected response.", "unavailable");
  }
}

export function toolResultText(result: ToolCallResult): string {
  return (result.content ?? [])
    .filter((part) => part.type === "text" && part.text)
    .map((part) => part.text)
    .join("\n")
    .trim();
}

export function classifyToolError(message: string): ErrorKind {
  const text = message.toLowerCase();
  if (text.includes("active chatacademia plan") || text.includes("no active plan") || text.includes("starter credits"))
    return "plan";
  if (text.includes("not enough credits") || text.includes("insufficient credits") || text.includes("out of credits"))
    return "credits";
  if (text.includes("rate limit") || text.includes("too many requests")) return "rate-limit";
  if (text.includes("sign in") || text.includes("connection ended") || text.includes("reconnect")) return "auth";
  if (text.includes("invalid") || text.includes("must ") || text.includes("expected")) return "input";
  if (text.includes("unavailable") || text.includes("try again later") || text.includes("timed out"))
    return "unavailable";
  return "unknown";
}

export function errorForHttpStatus(status: number, body: string): ChatAcademiaError {
  if (status === 401) return new ChatAcademiaError("Your ChatAcademia session expired. Sign in again.", "auth");
  if (status === 403)
    return new ChatAcademiaError(
      "ChatAcademia refused this connection. Sign in again or check that your email is verified.",
      "auth",
    );
  if (status === 429) return new ChatAcademiaError("Too many requests. Wait a minute and try again.", "rate-limit");
  if (status >= 500)
    return new ChatAcademiaError("ChatAcademia is temporarily unavailable. Try again later.", "unavailable");
  const detail = body.slice(0, 200).trim();
  return new ChatAcademiaError(`ChatAcademia answered ${status}${detail ? `: ${detail}` : ""}`, "unknown");
}

// Turns a JSON-RPC response of tools/call into the tool's structured output, or
// throws a ChatAcademiaError with the server's (user-facing) message.
export function unwrapToolResult<T>(response: JsonRpcResponse): T {
  if (response.error) {
    const kind = response.error.code === -32602 ? "input" : classifyToolError(response.error.message);
    throw new ChatAcademiaError(response.error.message, kind);
  }
  const result = (response.result ?? {}) as ToolCallResult;
  if (result.isError) {
    const message = toolResultText(result) || "ChatAcademia could not complete this request.";
    throw new ChatAcademiaError(message, classifyToolError(message));
  }
  if (result.structuredContent !== undefined) return result.structuredContent as T;
  const text = toolResultText(result);
  try {
    return JSON.parse(text) as T;
  } catch {
    return { text } as T;
  }
}

// Drops undefined, empty strings and empty arrays so optional MCP inputs are
// omitted instead of failing their minLength/minItems checks.
export function compactArguments(input: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    if (Array.isArray(value) && value.length === 0) continue;
    output[key] = typeof value === "string" ? value.trim() : value;
  }
  return output;
}
