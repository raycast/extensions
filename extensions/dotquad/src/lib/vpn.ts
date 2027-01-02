import type { Lookup } from "@dotquad/net";
import type { LocalNetwork } from "./local-network";
import type { Privacy } from "./types";

/**
 * One check is enough to say yes, but no needs both. `local` is undefined when this Mac's network
 * couldn't be read, and null when it isn't on one.
 */
export function combineVpn(local: LocalNetwork | null | undefined, me: Lookup | null) {
  const p = (me?.privacy ?? null) as Privacy | null;
  const tunnel = local?.tunnel ?? null;
  return {
    /** Null when a check that failed could have found one. */
    vpn: tunnel || p?.vpn || p?.relay ? true : p && local !== undefined ? false : null,
    tunnel,
    public_ip_is_vpn: p?.vpn ?? null,
    relay: p?.relay ?? null,
    hosting: p?.hosting ?? null,
    network: me?.network.org ?? null,
    note:
      [
        me ? "" : "The public IP couldn't be checked, so a VPN on the router wouldn't show.",
        local === undefined ? "This computer's network settings couldn't be read, so a VPN on it might not show." : "",
      ]
        .filter(Boolean)
        .join(" ") || null,
  };
}
