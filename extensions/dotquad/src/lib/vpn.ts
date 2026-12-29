import type { Lookup } from "@dotquad/net";
import type { LocalNetwork } from "./local-network";
import type { Privacy } from "./types";

/** Either check is enough on its own, so a failed one only leaves its half unknown. */
export function combineVpn(local: LocalNetwork | null, me: Lookup | null) {
  const p = (me?.privacy ?? null) as Privacy | null;
  const tunnel = local?.tunnel ?? null;
  return {
    /** Null when neither check could say. */
    vpn: tunnel || p?.vpn || p?.relay ? true : p ? false : null,
    tunnel,
    public_ip_is_vpn: p?.vpn ?? null,
    relay: p?.relay ?? null,
    hosting: p?.hosting ?? null,
    network: me?.network.org ?? null,
    note: me ? null : "The public IP couldn't be checked, so a VPN on the router wouldn't show.",
  };
}
