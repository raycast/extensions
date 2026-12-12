import { getStatus, getWifiNetworks } from "../lib/api";
import { isInternetOnline, wifiLabel } from "../lib/format";
import { withRouter } from "../lib/session";

/** Reads the router's status: internet, public IP, uptime, load and every Wi-Fi network with its on/off state. */
export default async function tool() {
  return withRouter(async (client) => {
    const status = await getStatus(client);
    const wifi = await getWifiNetworks(
      client,
      status.wifiForms.map((w) => w.form),
    );
    return {
      internetOnline: isInternetOnline(status.internetStatus) ?? Boolean(status.wanIp),
      publicIp: status.wanIp,
      connectionType: status.wanConnectionType,
      internetUptimeSeconds: status.wanUptime,
      cpuLoad: status.cpuUsage,
      memoryUsage: status.memUsage,
      devicesOnline: status.devices.filter((d) => d.active).length,
      wifiNetworks: wifi.map((n) => ({ network: n.form, label: wifiLabel(n.form), name: n.ssid, on: n.enabled })),
    };
  });
}
