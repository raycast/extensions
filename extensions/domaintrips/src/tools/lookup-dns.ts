import { runTool } from "../lib/api";
import { hostOf } from "../lib/input";

type Input = {
  /** The domain or host name, such as github.com, without the protocol or a path. */
  domain: string;
  /** Record types to read, such as A, AAAA, MX, NS, TXT, CNAME, SOA or CAA. Leave out for the common types. */
  types?: string[];
};

/** Returns DNS records from a public resolver and from the zone's own name servers. */
export default async function tool(input: Input) {
  const body: Record<string, unknown> = { domain: hostOf(input.domain) };
  if (input.types?.length) body.types = input.types.map((type) => type.trim().toUpperCase());
  const response = await runTool("dns-lookup", body);
  return response.data;
}
