import { authorize, signOut } from "./auth";
import { CLIENT_NAME, CLIENT_VERSION, MCP_URL } from "./config";
import {
  ChatAcademiaError,
  compactArguments,
  errorForHttpStatus,
  parseRpcBody,
  unwrapToolResult,
  type JsonRpcResponse,
} from "./mcp-protocol";

const PROTOCOL_VERSION = "2025-06-18";
const USER_AGENT = `${CLIENT_NAME}/${CLIENT_VERSION}`;

let requestId = 0;
let initializedToken: string | undefined;

async function post(token: string, method: string, params: unknown): Promise<JsonRpcResponse> {
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": PROTOCOL_VERSION,
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
  });
  const text = await response.text();
  if (!response.ok) {
    if (response.status === 401) initializedToken = undefined;
    throw errorForHttpStatus(response.status, text);
  }
  return parseRpcBody(text, response.headers.get("content-type") ?? "");
}

// initialize names this client ("chatacademia-raycast-extension"), which
// ChatAcademia records per connection, so Raycast extension usage is told
// apart from other Raycast MCP clients.
async function ensureInitialized(token: string) {
  if (initializedToken === token) return;
  const response = await post(token, "initialize", {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: CLIENT_NAME, title: "ChatAcademia for Raycast", version: CLIENT_VERSION },
  });
  if (response.error) throw new ChatAcademiaError(response.error.message, "unavailable");
  initializedToken = token;
}

export async function callTool<T>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  let token = await authorize();
  try {
    await ensureInitialized(token);
    return unwrapToolResult<T>(await post(token, "tools/call", { name, arguments: compactArguments(input) }));
  } catch (error) {
    // A revoked or expired session: sign in again once.
    if (error instanceof ChatAcademiaError && error.kind === "auth") {
      await signOut();
      token = await authorize();
      await ensureInitialized(token);
      return unwrapToolResult<T>(await post(token, "tools/call", { name, arguments: compactArguments(input) }));
    }
    throw error;
  }
}
