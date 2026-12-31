import { runTool } from "../lib/api";
import { hostOf } from "../lib/input";

type Input = {
  /** The host name, such as github.com, without the protocol or a path. */
  host: string;
  /** The TCP port to check. Leave out for 443. */
  port?: number;
};

/** Audits a server's TLS setup and certificate and grades it A+ to F. */
export default async function tool(input: Input) {
  const body: Record<string, unknown> = { host: hostOf(input.host) };
  if (input.port) body.port = input.port;
  const response = await runTool("ssl-checker", body);
  return response.data;
}
