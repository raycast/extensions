import { FRANK_MCP_URL, getAccessToken, signOut } from "./auth";

// Minimal MCP client over Streamable HTTP (JSON-RPC 2.0), enough for tools/call.
// Spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
const PROTOCOL_VERSION = "2025-06-18";

type JsonRpcResponse = {
  jsonrpc: "2.0";
  id?: number | string;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

type ToolResult = {
  content?: { type: string; text?: string }[];
  structuredContent?: unknown;
  isError?: boolean;
};

export class FrankError extends Error {}

let nextId = 1;

async function readJsonRpc(response: Response): Promise<JsonRpcResponse | undefined> {
  const type = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (!body.trim()) {
    return undefined;
  }
  if (type.includes("text/event-stream")) {
    // SSE: events are separated by a blank line, and one event's JSON can span several
    // data: lines. Join each event's data lines with "\n" before parsing, and keep the
    // last JSON-RPC response (result or error) in the stream.
    let last: JsonRpcResponse | undefined;
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => {
          const value = line.slice(5);
          return value.startsWith(" ") ? value.slice(1) : value;
        })
        .join("\n");
      if (!data.trim()) {
        continue;
      }
      const parsed = JSON.parse(data) as JsonRpcResponse;
      if ("result" in parsed || "error" in parsed) {
        last = parsed;
      }
    }
    return last;
  }
  return JSON.parse(body) as JsonRpcResponse;
}

async function post(
  token: string,
  message: object,
  sessionId?: string,
): Promise<{ data?: JsonRpcResponse; sessionId?: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": PROTOCOL_VERSION,
  };
  if (sessionId) {
    headers["Mcp-Session-Id"] = sessionId;
  }
  const response = await fetch(FRANK_MCP_URL, { method: "POST", headers, body: JSON.stringify(message) });
  if (response.status === 401) {
    await signOut();
    throw new FrankError("Your Frank sign-in expired. Run the command again to reconnect.");
  }
  if (!response.ok && response.status !== 202) {
    throw new FrankError(`Frank returned HTTP ${response.status}.`);
  }
  return { data: await readJsonRpc(response), sessionId: response.headers.get("mcp-session-id") ?? sessionId };
}

/** Calls one Frank MCP tool and returns its parsed result (structured content, or JSON text content). */
export async function callTool<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
  const token = await getAccessToken();

  const init = await post(token, {
    jsonrpc: "2.0",
    id: nextId++,
    method: "initialize",
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "raycast-frank-ai-researcher", version: "1.0.0" },
    },
  });
  if (init.data?.error) {
    throw new FrankError(init.data.error.message);
  }
  await post(token, { jsonrpc: "2.0", method: "notifications/initialized" }, init.sessionId);

  const call = await post(
    token,
    { jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } },
    init.sessionId,
  );
  if (call.data?.error) {
    throw new FrankError(call.data.error.message);
  }
  const result = call.data?.result as ToolResult | undefined;
  if (result === undefined || result === null) {
    throw new FrankError("Frank AI Researcher returned no result for " + name + ". Try again.");
  }
  const text = (result?.content ?? [])
    .filter((c) => c.type === "text" && c.text)
    .map((c) => c.text)
    .join("\n");
  if (result?.isError) {
    throw new FrankError(text || `Frank could not run ${name}.`);
  }
  if (result?.structuredContent !== undefined) {
    return result.structuredContent as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}
