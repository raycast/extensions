import { getPreferenceValues } from "@raycast/api";

const MCP = "https://mentionfox.com/mcp";

export interface Snapshot {
  report?: string;
  public_url?: string;
  note?: string;
  made_at?: string;
  already_bought?: boolean;
  credits_charged?: number;
  still_writing?: boolean;
  error?: string;
}

export interface RecentProfile {
  id: string;
  person_name?: string;
  company?: string;
  title?: string;
  enriched_at?: string;
  mentionfox_url?: string;
}

export interface Recent {
  profile_count?: number;
  recent_profiles?: RecentProfile[];
}

/** One tool call on the MentionFox MCP server. The access key is a bearer token; it is sent only to mentionfox.com. */
export async function callTool<T>(tool: string, args: Record<string, unknown>): Promise<T> {
  const { accessKey } = getPreferenceValues<Preferences>();
  const res = await fetch(MCP, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${accessKey}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  if (res.status === 401)
    throw new Error("MentionFox did not accept that access key. Make a new one in the extension preferences.");
  if (!res.ok) throw new Error(`MentionFox answered ${res.status}.`);
  const text = await res.text();
  const line = text.startsWith("{") ? text : (text.split("\n").find((l) => l.startsWith("data:")) ?? "{}").slice(5);
  const out = JSON.parse(line) as { error?: { message?: string }; result?: { content?: { text?: string }[] } };
  if (out.error) throw new Error(`MentionFox: ${out.error.message ?? "error"}`);
  const first = out.result?.content?.[0]?.text;
  return (first ? JSON.parse(first) : {}) as T;
}
