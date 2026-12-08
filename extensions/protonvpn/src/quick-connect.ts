import { showFailureToast } from "@raycast/utils";
import {
  bestServers,
  checkSetup,
  connect,
  connectedIp,
  disconnect,
  lastCountry,
  openConnect,
  refreshIfStale,
} from "./vpn";

// Toggle: off if connected, otherwise the fastest server in your last country (anywhere, the first time).
export default async function Command() {
  try {
    if (!(await checkSetup()).ready) return await openConnect();
    if (await connectedIp()) return await disconnect();
    refreshIfStale();
    const [servers, last] = await Promise.all([bestServers(), lastCountry()]);
    const server = servers.find((s) => s.country === last) ?? servers[0];
    if (!server)
      throw new Error(
        "No servers yet: sign in to the Proton VPN app so it downloads the server list",
      );
    await connect(server);
  } catch (error) {
    await showFailureToast(error, { title: "Quick Connect failed" });
  }
}
