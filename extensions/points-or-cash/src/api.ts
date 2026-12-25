// Calls the public Points or Cash MCP server (https://pointsorcash.app/mcp). No account or key is needed.
const MCP_URL = "https://pointsorcash.app/mcp";
export const SITE = "https://pointsorcash.app";

export async function callTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  if (!res.ok) throw new Error(`Points or Cash answered ${res.status}`);
  const body = (await res.json()) as { result?: { content?: { text?: string }[]; isError?: boolean } };
  const text = body.result?.content?.[0]?.text ?? "";
  if (body.result?.isError) throw new Error(text || "The tool returned an error");
  return JSON.parse(text) as T;
}

export const fmt = (n: number | null | undefined) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
