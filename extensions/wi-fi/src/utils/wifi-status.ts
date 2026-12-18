import { runAppleScript } from "@raycast/utils";
import { execFile } from "child_process";
import os from "os";

export type WifiStatus =
  | { state: "unavailable" }
  | { state: "off"; device: string }
  | { state: "disconnected"; device: string }
  | { state: "connected"; device: string; name?: string; nameHidden?: boolean; rssi?: number; ipAddress?: string };

// What the system prints in place of a network name it doesn't give out.
const REDACTED = "<redacted>";

// Reads the signal of the default Wi-Fi interface through CoreWLAN (the Objective-C bridge, no Apple
// Events). Fixed script, no input.
const CORE_WLAN_SCRIPT = `ObjC.import("CoreWLAN");
const wifi = $.CWWiFiClient.sharedWiFiClient.interface;
wifi.isNil() ? "{}" : JSON.stringify({ rssi: wifi.rssiValue, interfaceName: ObjC.unwrap(wifi.interfaceName) });`;

function run(file: string, args: string[], timeout: number) {
  return new Promise<string>((resolve, reject) => {
    execFile(file, args, { timeout }, (error, stdout) => (error ? reject(error) : resolve(String(stdout))));
  });
}

// Same lookup as the Toggle Wi-Fi command: the device of the "Wi-Fi" service, such as en0.
export function parseWifiDevice(serviceOrder: string) {
  for (const line of serviceOrder.split("\n")) {
    if (!line.includes("Wi-Fi")) continue;
    const match = line.match(/Device: ([^)\s]+)\)/);
    if (match) return match[1];
  }
  return undefined;
}

// "Wi-Fi Power (en0): On"
export function parseWifiPower(output: string) {
  const match = output.match(/:\s*(On|Off)\s*$/im);
  if (!match) return undefined;
  return match[1].toLowerCase() === "on";
}

// Top-level "  LinkStatusActive : TRUE" and "  SSID : name" lines of `ipconfig getsummary <device>`.
export function parseIpconfigSummary(summary: string) {
  const link = summary.match(/^ {2}LinkStatusActive : (TRUE|FALSE)$/m)?.[1];
  const ssid = summary.match(/^ {2}SSID : (.*)$/m)?.[1];
  return {
    linkActive: link === undefined ? undefined : link === "TRUE",
    name: ssid !== undefined && ssid !== REDACTED ? ssid : undefined,
    nameHidden: ssid === REDACTED,
  };
}

// Output of CORE_WLAN_SCRIPT. The bridge prints numbers as strings, such as {"rssi":"-37"}. An RSSI of
// 0 (no association) or out of range counts as none.
export function parseCoreWlanOutput(output: string) {
  try {
    const data = JSON.parse(output) as Record<string, unknown>;
    const rssi = typeof data.rssi === "string" || typeof data.rssi === "number" ? Number(data.rssi) : NaN;
    return {
      rssi: Number.isInteger(rssi) && rssi < 0 && rssi > -120 ? rssi : undefined,
      interfaceName: typeof data.interfaceName === "string" ? data.interfaceName : undefined,
    };
  } catch {
    return {};
  }
}

export function signalQuality(rssi: number) {
  if (rssi >= -50) return "Excellent";
  if (rssi >= -60) return "Good";
  if (rssi >= -70) return "Fair";
  return "Weak";
}

export function describeWifiStatus(status: WifiStatus, show: { name: boolean; ipAddress: boolean }) {
  switch (status.state) {
    case "unavailable":
      return { title: "Wi-Fi Status Unavailable", subtitle: "Open Wi-Fi Settings to check" };
    case "off":
      return { title: "Wi-Fi Off", subtitle: undefined };
    case "disconnected":
      return { title: "Not Connected", subtitle: "Wi-Fi is on" };
    case "connected": {
      const parts = [
        show.name && !status.name && status.nameHidden && "Name hidden",
        status.rssi !== undefined && `${signalQuality(status.rssi)} signal (${status.rssi} dBm)`,
        show.ipAddress && status.ipAddress,
      ].filter(Boolean);
      return {
        title: show.name && status.name ? status.name : "Wi-Fi Connected",
        subtitle: parts.length > 0 ? parts.join(" · ") : undefined,
      };
    }
  }
}

// The IPv4 address of the Wi-Fi device, leaving out self-assigned 169.254.x.x addresses.
export function wifiIpAddress(interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>, device: string) {
  return interfaces[device]?.find(
    (item) => item.family === "IPv4" && !item.internal && !item.address.startsWith("169.254."),
  )?.address;
}

export async function getWifiDevice() {
  const out = await run("/usr/sbin/networksetup", ["-listnetworkserviceorder"], 3_000);
  const device = parseWifiDevice(out);
  if (!device) throw new Error("No Wi-Fi device");
  return device;
}

export async function setWifiPower(device: string, on: boolean) {
  await run("/usr/sbin/networksetup", ["-setairportpower", device, on ? "on" : "off"], 10_000);
}

// The RSSI of `device`, or undefined (timeout, no signal, another or unknown interface). Never throws.
export async function readSignal(device: string, timeout = 3_000) {
  try {
    const out = await runAppleScript(CORE_WLAN_SCRIPT, { language: "JavaScript", timeout });
    const signal = parseCoreWlanOutput(out);
    return signal.interfaceName === device ? signal.rssi : undefined;
  } catch {
    return undefined;
  }
}

// Never throws: a failure becomes { state: "unavailable" }.
export async function getWifiStatus(): Promise<WifiStatus> {
  try {
    const device = await getWifiDevice();
    const power = parseWifiPower(await run("/usr/sbin/networksetup", ["-getairportpower", device], 3_000));
    if (power === undefined) return { state: "unavailable" };
    if (!power) return { state: "off", device };

    const [summary, rssi] = await Promise.all([
      run("/usr/sbin/ipconfig", ["getsummary", device], 3_000)
        .then(parseIpconfigSummary)
        .catch(() => undefined),
      readSignal(device),
    ]);
    const ipAddress = wifiIpAddress(os.networkInterfaces(), device);
    if (summary?.linkActive === false) return { state: "disconnected", device };
    if (summary?.linkActive === undefined && !ipAddress) return { state: "unavailable" };
    return {
      state: "connected",
      device,
      name: summary?.name,
      nameHidden: summary?.nameHidden || undefined,
      rssi,
      ipAddress,
    };
  } catch {
    return { state: "unavailable" };
  }
}
