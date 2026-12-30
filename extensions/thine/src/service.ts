import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport, StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { accessToken, resource } from "./auth";

type Tool = { name: string; arguments: Record<string, unknown> };
export class PlanError extends Error {}

async function read(tool: Tool, token: string, signal: AbortSignal) {
  const session = new Client({ name: "thine-raycast", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: { headers: { Authorization: "Bearer " + token }, redirect: "error" },
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000), ...(init?.signal ? [init.signal] : [])]),
      }),
  });
  try {
    await session.connect(transport, { signal, timeout: 20000 });
    const result = await session.callTool(tool, undefined, { signal, timeout: 20000 });
    const first = Array.isArray(result.content) ? result.content[0] : undefined;
    if (result.isError) {
      if (first?.type === "text" && /intelligence plan|subscription required|mcp access/i.test(first.text))
        throw new PlanError();
      throw new Error("Thine could not read this item.");
    }
    if (result.structuredContent) return result.structuredContent;
    if (first?.type === "text") return JSON.parse(first.text);
    throw new Error("No data returned.");
  } finally {
    await session.close().catch(() => undefined);
  }
}

export async function call(tool: Tool, signal: AbortSignal) {
  const token = await accessToken();
  try {
    return await read(tool, token, signal);
  } catch (error) {
    if (error instanceof StreamableHTTPError && error.code === 403) throw new PlanError();
    if (!(error instanceof StreamableHTTPError && error.code === 401) || signal.aborted) throw error;
    return read(tool, await accessToken(token), signal);
  }
}
