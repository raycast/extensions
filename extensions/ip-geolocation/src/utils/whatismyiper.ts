import axios from "axios";
import net from "net";
import { PrivacyList, WhatIsMyIPerResponse } from "../types/whatismyiper";

export const WHATISMYIPER_API = "https://whatismyiper.com/api/v1/ip/";

export const whatIsMyIPerPage = (ip: string) => `https://whatismyiper.com/ip/${encodeURIComponent(ip)}`;

export async function getWhatIsMyIPer(ip: string) {
  const response = await axios.get<WhatIsMyIPerResponse>(WHATISMYIPER_API + encodeURIComponent(ip), {
    timeout: 8000,
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; RaycastExtension)",
    },
  });
  return response.data;
}

// true = on the list, false = checked and not on it, null or missing = no answer for that list.
function listState(value: boolean | null | undefined, miss = "Not listed") {
  if (value === true) {
    return "Listed";
  }
  if (value === false) {
    return miss;
  }
  return "Not checked";
}

// Private and local ranges are on none of these lists, so they are never sent to the API.
const localAddresses = new net.BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  localAddresses.addSubnet(network, prefix, "ipv4");
}
localAddresses.addAddress("::", "ipv6");
localAddresses.addAddress("::1", "ipv6");
localAddresses.addSubnet("fc00::", 7, "ipv6");
localAddresses.addSubnet("fe80::", 10, "ipv6");

// Tor exit, iCloud Private Relay and VPN or datacenter list matches for a public address.
// Returns an empty list for private or reserved addresses. A failed request throws.
export async function getPrivacyLists(ip: string): Promise<PrivacyList[]> {
  if (localAddresses.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4")) {
    return [];
  }
  const data = await getWhatIsMyIPer(ip);
  if (data.scope !== "public" || !data.privacy) {
    return [];
  }
  return [
    { title: "Tor Exit", value: listState(data.privacy.tor) },
    { title: "iCloud Private Relay", value: listState(data.privacy.icloud_private_relay) },
    { title: "VPN or Datacenter", value: listState(data.privacy.vpn_or_datacenter, "No match") },
  ];
}
