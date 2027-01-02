import type { Tool } from "@raycast/api";
import { api } from "../lib/api";

type Input = {
  /** A server uuid from list-servers. */
  serverUuid: string;
  /** The `name` of a service from get-server-health, for example nginx, mysql or php. */
  service: string;
  /** Only for php: the `version` from get-server-health. */
  version?: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ serverUuid, service, version }) => {
  const server = await api.server(serverUuid);
  return {
    message: `Restart ${[service, version].filter(Boolean).join(" ")} on ${server.name}?`,
    info: [{ name: "Sites on This Server", value: String(server.total_site ?? "Unknown") }],
  };
};

export default async function tool({ serverUuid, service, version }: Input) {
  await api.restartService(serverUuid, service, version);
  return { restarted: service };
}
