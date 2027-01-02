const ENDPOINT = "https://web3coverage.com/mcp";

export async function callTool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": "web3coverage-raycast/1.0",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  if (res.status === 429) throw new Error("Too many requests, try again in a few minutes");
  if (!res.ok) throw new Error(`web3coverage is unavailable (${res.status})`);
  const body = (await res.json()) as { result?: { structuredContent?: T }; error?: { message?: string } };
  if (body.error || !body.result?.structuredContent) throw new Error(body.error?.message || "No data");
  return body.result.structuredContent;
}

export function tag(url: string, campaign: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set("utm_source", "raycast");
    u.searchParams.set("utm_medium", "addon");
    u.searchParams.set("utm_campaign", campaign);
    return u.toString();
  } catch {
    return url;
  }
}

export function usd(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `$${n.toPrecision(4)}`;
}

export function pct(n: number | undefined): string {
  if (n === undefined || n === null) return "";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

export type Coin = {
  symbol: string;
  name: string;
  price_usd: number;
  change_1h_pct: number;
  change_24h_pct: number;
  change_7d_pct: number;
  change_30d_pct: number;
  market_cap_usd: number;
  volume_24h_usd: number;
  url: string;
};
