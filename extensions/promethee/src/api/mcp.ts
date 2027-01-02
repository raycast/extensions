import { MCP_ENDPOINT, MCP_PROTOCOL_VERSIONS } from "./config";
import { MALFORMED_MESSAGE, PrometheeError, httpError, isNotesDisabled } from "./errors";
import { request, type FetchLike } from "./http";
import { parseToolResult, type ParsedToolResult } from "./parse";

export interface McpClientOptions {
  endpoint?: string;
  fetch?: FetchLike;
  getAccessToken: () => Promise<string>;
}

export class McpClient {
  private sessionId?: string;
  private protocolVersion: string = MCP_PROTOCOL_VERSIONS[0];
  private initialized = false;
  private nextId = 1;
  private readonly endpoint: string;
  private readonly fetchImpl: FetchLike;

  constructor(private readonly options: McpClientOptions) {
    this.endpoint = options.endpoint ?? MCP_ENDPOINT;
    this.fetchImpl = options.fetch ?? fetch;
  }

  reset(): void {
    this.sessionId = undefined;
    this.initialized = false;
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<ParsedToolResult> {
    const rpc = await this.rpc("tools/call", { name, arguments: args });
    const parsed = parseToolResult(rpc);
    if (!parsed.ok) {
      if (parsed.reason === "malformed") {
        throw new PrometheeError("malformed", MALFORMED_MESSAGE, { detail: parsed.text });
      }
      if (isNotesDisabled(parsed.message)) {
        throw new PrometheeError("notes_disabled", parsed.message, { detail: parsed.text });
      }
      throw new PrometheeError("api", parsed.message, { detail: parsed.text });
    }
    return parsed;
  }

  private async rpc(method: string, params?: unknown): Promise<unknown> {
    await this.ensureSession();
    return this.post(method, params, true);
  }

  private async ensureSession(): Promise<void> {
    if (this.initialized) return;
    let lastError: unknown;
    for (const version of MCP_PROTOCOL_VERSIONS) {
      this.protocolVersion = version;
      try {
        await this.post(
          "initialize",
          {
            protocolVersion: version,
            capabilities: {},
            clientInfo: { name: "raycast-promethee", version: "1.0.0" },
          },
          false
        );
        this.initialized = true;
        try {
          await this.post("notifications/initialized", undefined, false);
        } catch (error) {
          if (error instanceof PrometheeError && (error.kind === "unauthenticated" || error.kind === "offline"))
            throw error;
        }
        return;
      } catch (error) {
        lastError = error;
        this.reset();
        if (!(error instanceof PrometheeError) || error.kind === "unauthenticated" || error.kind === "offline")
          throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new PrometheeError("api", "Could not start a Promethee session.");
  }

  private async post(method: string, params: unknown, retrySession: boolean): Promise<unknown> {
    const id = method.startsWith("notifications/") ? undefined : this.nextId++;
    const token = await this.options.getAccessToken();
    const headers: Record<string, string> = {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "MCP-Protocol-Version": this.protocolVersion,
    };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    const body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    const result = await request(this.fetchImpl, this.endpoint, { method: "POST", headers, body });
    const session = result.headers.get("mcp-session-id");
    if (session) this.sessionId = session;

    if (result.status === 404 && retrySession && this.sessionId) {
      this.reset();
      await this.ensureSession();
      return this.post(method, params, false);
    }
    if (result.status === 202 || result.status === 204 || (method.startsWith("notifications/") && !result.text)) {
      return { result: {} };
    }
    if (result.status < 200 || result.status >= 300) {
      throw httpError(
        result.status,
        result.text || `HTTP ${result.status}`,
        result.headers.get("retry-after") ?? undefined
      );
    }
    const payload = result.json ?? parseSsePayload(result.text, id);
    if (payload == null) {
      if (method.startsWith("notifications/")) return { result: {} };
      throw new PrometheeError("malformed", MALFORMED_MESSAGE, { detail: result.text });
    }
    return payload;
  }
}

export function parseSsePayload(body: string, id: number | undefined): unknown {
  const messages: unknown[] = [];
  for (const block of body.split(/\n\n+/)) {
    const data = block
      .split(/\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data || data === "[DONE]") continue;
    try {
      messages.push(JSON.parse(data) as unknown);
    } catch {
      // Ignore keep-alive chunks that are not JSON.
    }
  }
  const matched = messages.find((message) => {
    const record = message && typeof message === "object" ? (message as Record<string, unknown>) : undefined;
    return id != null && record && (record.id === id || record.id === String(id));
  });
  if (matched) return matched;
  return messages.find((message) => {
    const record = message && typeof message === "object" ? (message as Record<string, unknown>) : undefined;
    return !!record && ("result" in record || "error" in record);
  });
}
