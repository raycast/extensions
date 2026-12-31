import { runTool } from "../lib/api";

type Input = {
  /** An IP address, a domain or an ASN, such as 8.8.8.8, github.com or AS15169. */
  query: string;
};

/** Returns the location, network owner, ASN and reverse DNS of an IP address, domain or ASN. */
export default async function tool(input: Input) {
  const response = await runTool("ip-lookup", { query: input.query.trim() });
  return response.data;
}
