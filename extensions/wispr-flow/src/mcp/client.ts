import { getAccessToken, MCP_URL } from "./auth";

/**
 * A small client for the Wispr Flow MCP server (Streamable HTTP transport).
 * It sends JSON-RPC requests, reads either a JSON or an event-stream reply and
 * keeps one MCP session per process.
 */

const PROTOCOL_VERSION = "2025-06-18";
const REQUEST_TIMEOUT_MS = 90_000;

export class McpError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = "McpError";
  }
}

class SessionExpiredError extends Error {}

export interface ToolResult {
  /** All text parts of the tool result joined together. */
  text: string;
  /** The structured result, or the text parsed as JSON when that works. */
  json?: unknown;
}

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

interface JsonRpcMessage {
  jsonrpc: "2.0";
  id?: number | string;
  result?: unknown;
  error?: { code: number; message: string };
}

let sessionId: string | undefined;
let initialized = false;
let initializing: Promise<void> | undefined;
let nextId = 1;

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function post(body: unknown, token: string): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": PROTOCOL_VERSION,
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  return fetch(MCP_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/** Sends one request. Refreshes the token once when the server answers 401. */
async function send(body: unknown): Promise<Response> {
  const response = await post(body, await getAccessToken());
  if (response.status !== 401) return response;
  await response.body?.cancel();
  return post(body, await getAccessToken({ forceRefresh: true }));
}

async function readMessage(
  response: Response,
  id: number,
): Promise<JsonRpcMessage> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (!contentType.includes("text/event-stream")) {
    const parsed = tryParseJson(text) as JsonRpcMessage | undefined;
    if (!parsed) {
      throw new McpError(
        `The Wispr Flow server sent an unreadable reply: ${text.slice(0, 200)}`,
      );
    }
    return parsed;
  }
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    const message = tryParseJson(data) as JsonRpcMessage | undefined;
    if (message && message.id === id) return message;
  }
  throw new McpError("The Wispr Flow server sent no reply to the request.");
}

async function initialize(): Promise<void> {
  const id = nextId++;
  const response = await send({
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "raycast-wispr-flow", version: "1.0.0" },
    },
  });
  if (!response.ok) {
    throw new McpError(
      `The Wispr Flow server refused the connection (HTTP ${response.status}): ${(await response.text()).slice(0, 300)}`,
    );
  }
  sessionId = response.headers.get("mcp-session-id") ?? undefined;
  const message = await readMessage(response, id);
  if (message.error)
    throw new McpError(message.error.message, message.error.code);

  const ack = await send({
    jsonrpc: "2.0",
    method: "notifications/initialized",
  });
  await ack.text();
  initialized = true;
}

function ensureInitialised(): Promise<void> {
  if (initialized) return Promise.resolve();
  initializing ??= initialize().finally(() => {
    initializing = undefined;
  });
  return initializing;
}

async function requestOnce<T>(method: string, params?: unknown): Promise<T> {
  const id = nextId++;
  const response = await send({ jsonrpc: "2.0", id, method, params });
  if (response.status === 404 && sessionId) throw new SessionExpiredError();
  if (!response.ok) {
    throw new McpError(
      `The Wispr Flow server returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`,
    );
  }
  const message = await readMessage(response, id);
  if (message.error)
    throw new McpError(message.error.message, message.error.code);
  return message.result as T;
}

async function request<T>(method: string, params?: unknown): Promise<T> {
  await ensureInitialised();
  try {
    return await requestOnce<T>(method, params);
  } catch (error) {
    if (!(error instanceof SessionExpiredError)) throw error;
    sessionId = undefined;
    initialized = false;
    await ensureInitialised();
    return requestOnce<T>(method, params);
  }
}

const READ_ONLY_NAME = /^(get|list|search|resolve)_/;

/** True only for tools that are clearly a read. Everything else needs the user's confirmation. */
export function isReadOnlyTool(
  tool: Pick<McpTool, "name" | "annotations">,
): boolean {
  return (
    tool.annotations?.readOnlyHint !== false && READ_ONLY_NAME.test(tool.name)
  );
}

/** Lists every tool the Wispr Flow MCP server offers to this account. */
export async function listTools(): Promise<McpTool[]> {
  const tools: McpTool[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const result = await request<{ tools?: McpTool[]; nextCursor?: string }>(
      "tools/list",
      cursor ? { cursor } : {},
    );
    tools.push(...(result.tools ?? []));
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return tools;
}

/** Calls one MCP tool. Throws McpError when the tool reports an error. */
export async function callTool(
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolResult> {
  const cleaned = Object.fromEntries(
    Object.entries(args).filter(([, v]) => v !== undefined && v !== ""),
  );
  const result = await request<{
    content?: { type: string; text?: string }[];
    structuredContent?: unknown;
    isError?: boolean;
  }>("tools/call", { name, arguments: cleaned });

  const text = (result.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text as string)
    .join("\n");
  if (result.isError) {
    throw new McpError(text || `The Wispr Flow tool "${name}" failed.`);
  }
  return { text, json: result.structuredContent ?? tryParseJson(text) };
}

/** For AI tools: returns parsed JSON when there is any, otherwise the text. */
export async function callToolForAI(
  name: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const { text, json } = await callTool(name, args);
  return json ?? text;
}
