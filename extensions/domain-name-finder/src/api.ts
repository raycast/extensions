/**
 * Findadomain.name's public name tools (no key, no account): https://findadomain.name/api/mcp, asked with plain JSON.
 * Every answer comes from the registries at that moment.
 */
const ENDPOINT = "https://findadomain.name/api/mcp";

/** At most this many domains go into one check. */
const PER_CHECK = 25;

export interface Domain {
  domain: string;
  /** True when it can be registered now, false when somebody has it, null when its registry did not answer. */
  available: boolean | null;
  is_premium?: boolean;
  price_per_year: string | null;
  price_note: string | null;
  promotion?: { registrar: string; first_year_usd: number; renews_usd: number | null } | null;
  register_url?: string | null;
  live_check_url?: string | null;
  register_options?: Record<string, string> | null;
}

interface ToolAnswer {
  results?: Domain[] | number;
  brandable?: Domain[] | number;
  domain_hacks?: Domain[] | number;
  retry_after_seconds?: number;
  error?: string;
}

async function callTool(name: string, args: object, signal?: AbortSignal): Promise<ToolAnswer> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": "findadomain-raycast/1.0",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal,
  });
  if (!response.ok) throw new Error(`Findadomain.name answered ${response.status}. Try again in a moment.`);
  const text = await response.text();
  // The answer is one JSON object, or the same object in the data line of an event stream.
  const lines = text.split("\n").filter((line) => line.startsWith("data:"));
  const last = lines[lines.length - 1];
  const body = JSON.parse(last ? last.slice("data:".length) : text) as {
    result?: { structuredContent?: ToolAnswer };
    error?: { message?: string };
  };
  const answer = body.result?.structuredContent;
  if (!answer || answer.error) throw new Error(answer?.error ?? body.error?.message ?? "No answer. Try again.");
  return answer;
}

const domainsOf = (value: Domain[] | number | undefined): Domain[] => (Array.isArray(value) ? value : []);

/** One name in many endings: "acme" in all of `tlds`, or in the fifty most used when none are given. */
export async function checkName(name: string, tlds: readonly string[] | null, signal?: AbortSignal): Promise<Domain[]> {
  const answer = await callTool("search_domain", tlds ? { name, tlds } : { name }, signal);
  return domainsOf(answer.results);
}

/** Several full domains, in the order given. */
export async function checkDomains(domains: readonly string[], signal?: AbortSignal): Promise<Domain[]> {
  const parts: string[][] = [];
  for (let i = 0; i < domains.length; i += PER_CHECK) parts.push(domains.slice(i, i + PER_CHECK));
  const answers = await Promise.all(parts.map((part) => callTool("check_availability", { domains: part }, signal)));
  const found = new Map(answers.flatMap((a) => domainsOf(a.results)).map((d) => [d.domain.toLowerCase(), d]));
  return domains.flatMap((d) => found.get(d) ?? []);
}

/** Free names for an idea, and after how many seconds the same question brings more of them. */
export async function findNames(
  idea: string,
  tlds: readonly string[] | null,
  signal?: AbortSignal,
): Promise<{ names: Domain[]; moreAfter: number | null }> {
  const answer = await callTool("find_domains", tlds ? { idea, tlds } : { idea }, signal);
  const names = [...domainsOf(answer.brandable), ...domainsOf(answer.domain_hacks)].filter((d) => d.available);
  return { names, moreAfter: answer.retry_after_seconds ?? null };
}
