import { Action, type Tool } from "@raycast/api";
import { api } from "../lib/api";

type Input = {
  /** A server uuid from list-servers. */
  serverUuid: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ serverUuid }) => {
  const server = await api.server(serverUuid);
  return {
    style: Action.Style.Destructive,
    message: `Reboot ${server.name}? Every site on it goes offline until it is back.`,
    info: [
      { name: "Sites", value: String(server.total_site ?? "Unknown") },
      { name: "IP Address", value: server.ip_address ?? server.ipv6_address ?? "Unknown" },
    ],
  };
};

export default async function tool({ serverUuid }: Input) {
  await api.reboot(serverUuid);
  return { started: true, note: "The reboot was sent. This does not confirm that the server is back online." };
}
