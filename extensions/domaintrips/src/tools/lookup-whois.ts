import { runTool } from "../lib/api";
import { hostOf } from "../lib/input";

type Input = {
  /** The domain name, such as github.com, without the protocol or a path. */
  domain: string;
};

/** Returns the registration record of a domain. */
export default async function tool(input: Input) {
  const response = await runTool("whois-lookup", { domain: hostOf(input.domain) });
  return response.data;
}
