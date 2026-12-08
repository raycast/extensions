import { LaunchType, launchCommand } from "@raycast/api";
import {
  bestServers,
  checkSetup,
  connect,
  connectedIp,
  disconnect,
  lastCountry,
  refreshIfStale,
} from "./vpn";

// Toggle: off if connected, otherwise the fastest server in your last country (anywhere, the first time).
export default async function Command() {
  if (!(await checkSetup()).ready)
    return launchCommand({ name: "connect", type: LaunchType.UserInitiated });
  if (await connectedIp()) return disconnect();
  refreshIfStale();
  const [servers, last] = await Promise.all([bestServers(), lastCountry()]);
  await connect(servers.find((s) => s.country === last) ?? servers[0]);
}
