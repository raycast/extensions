import axios from "axios";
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

// true = on the list, false = checked and not on it, null = the list was not checked.
function listState(value: boolean | null | undefined) {
  if (value === true) {
    return "Listed";
  }
  if (value === false) {
    return "Not listed";
  }
  return "Not checked";
}

// Tor exit, iCloud Private Relay and VPN or datacenter list matches for a public address.
// Returns an empty list for private or reserved addresses, which are on none of these lists.
export async function getPrivacyLists(ip: string): Promise<PrivacyList[]> {
  try {
    const data = await getWhatIsMyIPer(ip);
    if (data.scope !== "public" || !data.privacy) {
      return [];
    }
    return [
      { title: "Tor Exit", value: listState(data.privacy.tor) },
      { title: "iCloud Private Relay", value: listState(data.privacy.icloud_private_relay) },
      {
        title: "VPN or Datacenter",
        // These lists only ever confirm a match, so a miss is not proof the address is not a VPN.
        value: data.privacy.vpn_or_datacenter === true ? "Listed" : "No match",
      },
    ];
  } catch (reason) {
    console.error(`getPrivacyLists error: ${reason}`);
    return [];
  }
}
