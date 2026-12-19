import type { DefaultRoute } from "../types";

/** Parses `route -n get default`. Not `ip route`: that doesn't exist on macOS. */
export function parseRouteGet(output: string): DefaultRoute {
  const gateway = output.match(/^\s*gateway:\s*(\S+)/m)?.[1] ?? null;
  const iface = output.match(/^\s*interface:\s*(\S+)/m)?.[1] ?? null;
  return { gateway, interface: iface };
}

/** Parses `arp -n <ip>`: "? (192.168.0.1) at 02:00:5e:00:00:01 on en1 ifscope [ethernet]". */
export function parseArp(output: string): string | null {
  const m = output.match(/ at ([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5}) /i);
  return m ? m[1].toLowerCase() : null;
}

/** Parses `networksetup -listallhardwareports` into device → service name ("en1" → "Wi-Fi"). */
export function parseHardwarePorts(output: string): Record<string, string> {
  const map: Record<string, string> = {};
  const blocks = output.split(/\n\s*\n/);
  for (const block of blocks) {
    const port = block.match(/Hardware Port: (.+)/)?.[1]?.trim();
    const device = block.match(/Device: (\S+)/)?.[1]?.trim();
    if (port && device) map[device] = port;
  }
  return map;
}

/** Parses `netstat -rn -f inet`: interfaces that carry a default route. */
export function parseDefaultRouteInterfaces(output: string): string[] {
  return output
    .split("\n")
    .filter((line) => /^default\s/.test(line))
    .map((line) => line.trim().split(/\s+/)[3])
    .filter((iface): iface is string => Boolean(iface));
}
