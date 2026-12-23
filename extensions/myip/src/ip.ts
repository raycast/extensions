import { isIP } from "node:net";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

export interface LocalIPv4 {
  address: string;
  interfaceName: string;
}

/**
 * Interfaces that are created by Docker, VPNs, virtual machines, AirDrop or
 * other OS services. They must never win over a physical Wi-Fi/Ethernet NIC.
 */
const VIRTUAL_INTERFACE_PATTERNS: RegExp[] = [
  /^utun/i,
  /^bridge/i,
  /^awdl/i,
  /^llw/i,
  /^gif/i,
  /^stf/i,
  /^anpi/i,
  /^ap\d/i,
  /^vmenet/i,
  /^p2p/i,
  /^ipsec/i,
  /^tun/i,
  /^tap/i,
  /^ppp/i,
  /^wg/i,
  /^tailscale/i,
  /^zt/i,
  /^docker/i,
  /^br-/i,
  /^veth/i,
  /^virbr/i,
  /^cni/i,
  /^flannel/i,
  /^tunl/i,
  /^podman/i,
  /^vmnet/i,
  /^vboxnet/i,
  /^vEthernet/i,
  /^hyper-v/i,
  /^loopback/i,
  /^teredo/i,
  /^isatap/i,
  /^bluetooth/i,
  /^npcap/i,
  /^sppp/i,
];

export function isVirtualInterface(interfaceName: string): boolean {
  return VIRTUAL_INTERFACE_PATTERNS.some((pattern) => pattern.test(interfaceName));
}

/** Global-unicast and unique-local addresses are useful beyond link-local scope. */
export function isUsableIPv6(address: string): boolean {
  return isIP(address) === 6 && /^(?:[23]|f[cd])/i.test(address);
}
function isUsableIPv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [first, second] = address.split(".").map(Number);
  return first > 0 && first < 224 && first !== 127 && !(first === 169 && second === 254);
}

export interface MenuAdapter {
  name: string;
  internal: boolean;
  virtual: boolean;
  ipv4?: string;
  ipv6?: string;
  addresses: { address: string; family: "IPv4" | "IPv6" }[];
}

export function summarizeAdapters(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): MenuAdapter[] {
  return Object.entries(interfaces)
    .flatMap(([name, entries]) => {
      if (!entries?.length) return [];
      const addresses: MenuAdapter["addresses"] = entries.flatMap((entry) => {
        const family = isIP(entry.address);
        return family ? [{ address: entry.address, family: family === 4 ? ("IPv4" as const) : ("IPv6" as const) }] : [];
      });
      const usable = entries.filter((entry) => !entry.internal);
      return [
        {
          name,
          internal: entries.every((entry) => entry.internal),
          virtual: isVirtualInterface(name),
          ipv4: usable.find((entry) => isUsableIPv4(entry.address))?.address,
          ipv6: usable.find((entry) => isUsableIPv6(entry.address))?.address,
          addresses,
        },
      ];
    })
    .sort((a, b) => interfaceRank(a.name) - interfaceRank(b.name) || a.name.localeCompare(b.name));
}

/** Raycast menu item titles must be distinct at the same level, including multiple addresses on one adapter. */
export function getInterfaceMenuItems(adapters: MenuAdapter[]): { title: string; address: string; label: string }[] {
  const items = new Map<string, { title: string; address: string; label: string }>();
  for (const adapter of adapters) {
    for (const entry of adapter.addresses) {
      const label = `${adapter.name} · ${entry.family}${adapter.virtual ? " (Virtual)" : ""}`;
      const title = `${label} · ${entry.address}`;
      if (!items.has(title)) items.set(title, { title, address: entry.address, label });
    }
  }
  return [...items.values()];
}

export function selectMenuAdapter(adapters: MenuAdapter[], preferred?: string | null): MenuAdapter | undefined {
  const usable = adapters.filter((adapter) => !adapter.internal && (adapter.ipv4 || adapter.ipv6));
  return (
    usable.find((adapter) => adapter.name === preferred) ?? usable.find((adapter) => !adapter.virtual) ?? usable[0]
  );
}

export function chooseMenuDisplay<T extends { name: string; ip?: string }>(
  options: T[],
  preferred?: string | null,
): T | undefined {
  return (
    options.find((option) => option.name === preferred && option.ip) ??
    options.find((option) => option.ip) ??
    options.find((option) => option.name === preferred) ??
    options[0]
  );
}

export function isValidIPv4(value: string): boolean {
  const parts = value.trim().split(".");
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

export function isPrivateIPv4(value: string): boolean {
  if (!isValidIPv4(value)) {
    return false;
  }

  const [first, second] = value.split(".").map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

/** Pull the first valid IPv4 address out of a plain text / HTML response. */
export function extractIPv4(text: string): string | null {
  const candidates = text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [];
  return candidates.find(isValidIPv4) ?? null;
}

function interfaceRank(interfaceName: string): number {
  if (/^en0$/i.test(interfaceName)) return 0;
  if (/^en\d+/i.test(interfaceName)) return 1;
  if (/^eth0$/i.test(interfaceName)) return 2;
  if (/^eth\d+/i.test(interfaceName)) return 3;
  if (/^wlan0$/i.test(interfaceName)) return 4;
  if (/^wlan\d+/i.test(interfaceName)) return 5;
  if (/^wi-?fi$/i.test(interfaceName)) return 6;
  if (/^ethernet$/i.test(interfaceName)) return 7;
  return 100;
}

/**
 * Keep only real, private IPv4 addresses on physical interfaces.
 * `interfaces` is injectable so the filtering rules can be tested directly.
 */
export function filterLocalIPv4(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): LocalIPv4[] {
  const found: LocalIPv4[] = [];
  const seen = new Set<string>();

  for (const [interfaceName, addresses] of Object.entries(interfaces)) {
    if (!addresses || isVirtualInterface(interfaceName)) {
      continue;
    }

    for (const info of addresses) {
      const family = String(info.family);
      if (info.internal || (family !== "IPv4" && family !== "4")) {
        continue;
      }
      if (!isPrivateIPv4(info.address) || seen.has(info.address)) {
        continue;
      }

      seen.add(info.address);
      found.push({ address: info.address, interfaceName });
    }
  }

  return found.sort((left, right) => {
    const rank = interfaceRank(left.interfaceName) - interfaceRank(right.interfaceName);
    return rank !== 0 ? rank : left.interfaceName.localeCompare(right.interfaceName);
  });
}

export function getLocalIPv4(): LocalIPv4[] {
  return filterLocalIPv4();
}

/** Prefer usable non-link-local IPv6 addresses on physical interfaces. */
export function getLocalIPv6(): LocalIPv4[] {
  const found: LocalIPv4[] = [];
  const seen = new Set<string>();
  for (const [interfaceName, addresses] of Object.entries(networkInterfaces())) {
    if (!addresses || isVirtualInterface(interfaceName)) continue;
    for (const info of addresses) {
      if (info.internal || !isUsableIPv6(info.address) || seen.has(info.address)) continue;
      seen.add(info.address);
      found.push({ address: info.address, interfaceName });
    }
  }
  return found.sort(
    (a, b) =>
      interfaceRank(a.interfaceName) - interfaceRank(b.interfaceName) || a.interfaceName.localeCompare(b.interfaceName),
  );
}
