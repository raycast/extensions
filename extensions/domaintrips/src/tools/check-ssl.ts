import { runTool } from "../lib/api";
import { hostOf, portOf } from "../lib/input";

type Input = {
  /** The host name, such as github.com, without the protocol or a path. */
  host: string;
  /** The TCP port to check. Leave out for 443. */
  port?: number;
};

/** Audits a server's TLS setup and certificate and grades it A+ to F. */
export default async function tool(input: Input) {
  const body: Record<string, unknown> = { host: hostOf(input.host) };
  const port = input.port ?? portOf(input.host);
  if (port) body.port = port;
  const response = await runTool("ssl-checker", body);
  return response.data;
}
