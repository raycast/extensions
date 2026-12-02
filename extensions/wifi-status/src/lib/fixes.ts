import { BIN, exec, type Exec } from "./exec";
import { parseGetifaddr } from "./parse/ifconfig";
import { parseHardwarePorts } from "./parse/route";

export const DNS_PRESETS = {
  router: { title: "Router (Automatic)", servers: [] as string[] },
  cloudflare: { title: "Cloudflare", servers: ["1.1.1.1", "1.0.0.1"] },
  google: { title: "Google", servers: ["8.8.8.8", "8.8.4.4"] },
} as const;

export type DnsPreset = keyof typeof DNS_PRESETS;

const SAFE_INTERFACE = /^en\d+$/;

/** A network service name as networksetup prints it: letters, digits, spaces and a few signs only. */
// Service names as macOS shows them ("Wi-Fi", "USB 10/100/1000 LAN"); never a quote, so single-quoting is safe.
const SAFE_SERVICE = /^[\w .()/-]{1,64}$/;

/**
 * The network service of an interface ("en1" → "Wi-Fi"), from `networksetup -listnetworkserviceorder`, which
 * lists the service name (users can rename it) above "(Hardware Port: …, Device: en1)".
 */
export async function serviceForInterface(iface: string, run: Exec = exec): Promise<string | null> {
  const out = (await run(BIN.networksetup, ["-listnetworkserviceorder"], { timeoutMs: 5000 })).stdout;
  const service = parseServiceOrder(out)[iface] ?? null;
  return service && SAFE_SERVICE.test(service) ? service : null;
}

/** Parses `networksetup -listnetworkserviceorder` into device → service name. */
export function parseServiceOrder(output: string): Record<string, string> {
  const map: Record<string, string> = {};
  const lines = output.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const dev = lines[i].match(/Device: (\w+)\)/)?.[1];
    const name = lines[i - 1].match(/^\((?:\*|\d+)\) (.+)$/)?.[1];
    if (dev && name) map[dev] = name.trim();
  }
  return map;
}

/**
 * The network port that carries the traffic: the default route's physical port (beneath a VPN tunnel too),
 * else the Wi-Fi port. One helper for switching DNS, the speed test's counters and the router page.
 */
export function trafficPort(
  route: { interface: string | null; physical?: string | null },
  wifi: string | null,
): string | null {
  const port = route.physical ?? route.interface;
  return port && /^en\d+$/.test(port) ? port : wifi;
}

/** The Wi-Fi interface, e.g. "en0", from the hardware ports. */
export async function wifiInterface(run: Exec = exec): Promise<string | null> {
  const ports = parseHardwarePorts(
    (await run(BIN.networksetup, ["-listallhardwareports"], { timeoutMs: 5000 })).stdout,
  );
  return Object.entries(ports).find(([, name]) => /wi-?fi|airport/i.test(name))?.[0] ?? null;
}

/** Runs a fixed shell command as administrator: macOS shows its own password dialog. */
async function runAsAdmin(command: string, run: Exec = exec): Promise<void> {
  const script = `do shell script "${command.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}" with administrator privileges`;
  const r = await run(BIN.osascript, ["-e", script], { timeoutMs: 120_000 });
  if (r.code !== 0) {
    if (/User canceled|-128/.test(r.stderr)) throw new Error("Canceled");
    throw new Error(r.stderr.trim() || "Failed");
  }
}

/**
 * Sets the DNS servers of a network service. Admin users need no password (tested); for others macOS
 * refuses, and the command is repeated with the password dialog.
 */
export async function setDns(service: string, servers: readonly string[], run: Exec = exec): Promise<void> {
  if (!SAFE_SERVICE.test(service)) throw new Error("Unexpected network service name");
  const args = ["-setdnsservers", service, ...(servers.length ? servers : ["Empty"])];
  // Success is what the system reports back, not the absence of an error message.
  const applied = async () => sameServers(await currentDns(service, run), servers);
  const r = await run(BIN.networksetup, args, { timeoutMs: 10_000 });
  if (r.code === 0 && (await applied())) return;
  // Fixed command, a validated service name and fixed server addresses (DNS_PRESETS) only.
  const quoted = args.map((a) => `'${a}'`).join(" ");
  await runAsAdmin(`${BIN.networksetup} ${quoted}`, run);
  if (!(await applied())) throw new Error("The DNS setting didn't change");
}

export const sameServers = (now: readonly string[], want: readonly string[]) =>
  now.length === want.length && want.every((w) => now.includes(w));

export async function currentDns(service: string, run: Exec = exec): Promise<string[]> {
  const out = (await run(BIN.networksetup, ["-getdnsservers", service], { timeoutMs: 5000 })).stdout;
  return out.includes("There aren't any")
    ? []
    : out
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
}

export async function flushDns(run: Exec = exec): Promise<void> {
  await runAsAdmin("/usr/bin/dscacheutil -flushcache; /usr/bin/killall -HUP mDNSResponder", run);
}

/**
 * Renews the DHCP lease with Apple's supported command (`networksetup -setdhcp <service>`), the same as
 * System Settings → Network → Wi-Fi → Details → TCP/IP → Renew DHCP Lease. macOS asks for the password.
 */
export async function renewDhcp(iface: string, run: Exec = exec): Promise<void> {
  if (!SAFE_INTERFACE.test(iface)) throw new Error(`Unexpected interface ${iface}`);
  const service = await serviceForInterface(iface, run);
  if (!service) throw new Error("Couldn't find the network service");
  // Only renew a lease that already comes from DHCP: -setdhcp would replace a manual address.
  const info = (await run(BIN.networksetup, ["-getinfo", service], { timeoutMs: 5000 })).stdout;
  if (!/^DHCP Configuration/m.test(info)) {
    throw new Error("This network uses a manually set address, so there is no lease to renew.");
  }
  await runAsAdmin(`${BIN.networksetup} -setdhcp '${service}'`, run);
}

/** Turns Wi-Fi off and on. No password needed. */
export async function toggleWifi(iface: string, run: Exec = exec, waitSeconds = 20): Promise<void> {
  if (!SAFE_INTERFACE.test(iface)) throw new Error(`Unexpected interface ${iface}`);
  const off = await run(BIN.networksetup, ["-setairportpower", iface, "off"], { timeoutMs: 10_000 });
  if (off.code !== 0) throw new Error(off.stderr.trim() || "Couldn't turn Wi-Fi off");
  await new Promise((r) => setTimeout(r, 1500));
  const on = await run(BIN.networksetup, ["-setairportpower", iface, "on"], { timeoutMs: 10_000 });
  if (on.code !== 0) throw new Error(on.stderr.trim() || "Couldn't turn Wi-Fi on");
  // Turning the radio on is not yet a connection: only report success once the Mac has an address again.
  for (let i = 0; i < waitSeconds; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    // A self-assigned 169.254.x.x address means the router never answered (no DHCP): not reconnected.
    const addr = parseGetifaddr((await run(BIN.ipconfig, ["getifaddr", iface], { timeoutMs: 3000 })).stdout);
    if (addr && !addr.startsWith("169.254.")) return;
  }
  throw new Error("Wi-Fi is back on but hasn't rejoined a network yet. Pick your network in Wi-Fi Settings.");
}
