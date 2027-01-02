import { runTool } from "../lib/api";
import { checkHost, checkPort } from "../lib/input";

type Input = {
  /** The host name, such as github.com, without the protocol or a path. */
  host: string;
  /** The TCP port to check. Leave out for 443. */
  port?: number;
};

/** Audits a server's TLS setup and certificate and grades it A+ to F. */
export default async function tool(input: Input) {
  const checked = checkHost(input.host);
  if (!checked.ok) throw new Error(checked.error);
  const body: Record<string, unknown> = { host: checked.value.host };
  if (input.port !== undefined) {
    const port = checkPort(input.port);
    if (!port.ok) throw new Error(port.error);
    body.port = port.value;
  } else if (checked.value.port) {
    body.port = checked.value.port;
  }
  const response = await runTool("ssl-checker", body);
  return response.data;
}
