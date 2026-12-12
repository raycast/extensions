import { getStatus } from "../lib/api";
import { displayMac } from "../lib/net";
import { withRouter } from "../lib/session";

/** Lists the devices connected to the router: name, IP, MAC address, how they connect and whether they're online. */
export default async function tool() {
  const status = await withRouter(getStatus);
  return status.devices.map((d) => ({
    name: d.hostname,
    ip: d.ip,
    mac: displayMac(d.mac),
    connection: d.connection.kind,
    band: d.connection.band,
    online: d.active,
  }));
}
