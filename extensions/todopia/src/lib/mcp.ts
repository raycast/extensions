// One JSON-RPC call to a tool on todopia's /mcp. The endpoint is stateless (a POST per message, answered with JSON),
// so a tools/call needs no initialize first.

export type Fetch = typeof fetch;

/** The MCP protocol version the extension speaks (todopia's go-sdk serves it). */
export const PROTOCOL_VERSION = "2025-11-25";

/** How long one request may take before it counts as lost (it may still have arrived). */
export const REQUEST_TIMEOUT_MS = 15_000;

/** What a tool call came back with. */
export type ToolResult =
  /** The tool ran: its structured answer. */
  | { kind: "ok"; value: unknown }
  /** The tool refused in plain words (isError): nothing was changed. */
  | { kind: "refused"; message: string };

/** HttpError is an answer that is not a JSON-RPC result: an HTTP status, or a JSON-RPC error. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** callTool calls tool name with args as the bearer of token. Network failures throw as fetch throws them. */
export async function callTool(
  doFetch: Fetch,
  server: string,
  token: string,
  name: string,
  args: unknown,
): Promise<ToolResult> {
  const res = await doFetch(`${server}/mcp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": PROTOCOL_VERSION,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new HttpError(res.status, `todopia answered ${res.status}`);
  const body = (await res.json()) as {
    result?: { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };
    error?: { code: number; message: string };
  };
  if (body.error) throw new HttpError(res.status, `todopia refused the call: ${body.error.message}`);
  const r = body.result;
  if (!r) throw new HttpError(res.status, "todopia sent an answer without a result");
  const text = (r.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");
  if (r.isError) return { kind: "refused", message: text || "todopia did not take it." };
  if (r.structuredContent !== undefined) return { kind: "ok", value: r.structuredContent };
  try {
    return { kind: "ok", value: JSON.parse(text) };
  } catch (e) {
    throw new HttpError(res.status, `todopia's answer did not read: ${(e as Error).message}`);
  }
}

/**
 * mayHaveArrived reports whether a failed request may have made a change in todopia: false for the errors that prove
 * it never left this Mac (no network, no address, nothing listening) and for todopia's own refusals (a 4xx: it changed
 * nothing), true for everything else (a timeout, a reset connection, a 5xx from todopia or its proxy). A capture whose
 * send may have arrived is checked before it is sent again.
 */
export function mayHaveArrived(err: unknown): boolean {
  if (err instanceof HttpError) return err.status >= 500 || err.status === 408;
  const code = errorCode(err);
  return !(code !== undefined && NOT_SENT.has(code));
}

const NOT_SENT = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ENETDOWN",
  "EADDRNOTAVAIL",
  "UND_ERR_CONNECT_TIMEOUT",
  "ERR_INVALID_URL",
]);

/** errorCode finds a Node error code on err or its cause (undici wraps it: TypeError "fetch failed" { cause }). */
function errorCode(err: unknown): string | undefined {
  for (let e = err, depth = 0; e && typeof e === "object" && depth < 5; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
    e = (e as { cause?: unknown }).cause;
  }
  if (err instanceof TypeError && /invalid url/i.test(err.message)) return "ERR_INVALID_URL";
  return undefined;
}
