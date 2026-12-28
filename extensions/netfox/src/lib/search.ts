import { Alert, Device } from "./documents";

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .replace(/’/g, "'")
    .toLowerCase();

const ADDRESS = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Whether every word of the search is somewhere in the fields. Raycast's own filter matches the
 * beginning of words, which finds neither `1.42` in an IP address nor the end of a MAC. A complete
 * IPv4 address is that address alone: `192.168.1.1` is not `192.168.1.11`.
 */
export function matches(fields: (string | number | null | undefined)[], search: string): boolean {
  const words = plain(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const texts = fields.filter((field) => field !== null && field !== undefined).map((field) => plain(String(field)));
  return words.every((word) => texts.some((text) => (ADDRESS.test(word) ? text === word : text.includes(word))));
}

/**
 * What finds the device an alert is about. The alert keeps the name of its time, which can since be
 * nobody's ("Apple, Inc. · Phone") or several devices': only one that has it alone is found by it.
 */
export function searchFor({ device, ipv4 }: Pick<Alert, "device" | "ipv4">, devices: Pick<Device, "name">[]): string {
  const isItsOwn = devices.filter(({ name }) => name === device).length === 1;
  return isItsOwn ? device : (ipv4 ?? device);
}

/** What a device is found by. Its MAC in the spellings people paste: `aa:bb:…`, `aa-bb-…`, `aabb…`. */
export function deviceFields(device: Device) {
  const { name, vendor, model, ipv4, ipv6, mac, kind, services } = device;
  return [
    name,
    vendor,
    model,
    ipv4,
    ipv6,
    mac,
    mac?.replaceAll(":", "-"),
    mac?.replaceAll(":", ""),
    kind === "unknown" ? null : kind,
    ...services,
    device.thisMac ? "this mac" : null,
  ];
}
