import { LocalStorage } from "@raycast/api";
import { networkInterfaces } from "os";
import { useEffect, useState } from "react";
import type { PublicIpState } from "../core/panes";
import { parseRoute } from "../core/pings";
import { run } from "../core/proc";
import { type IpService, type PublicIp, curlArgs, isFresh, parseAnswer } from "../core/public-ip";

const KEY = "public-ip";
/** How often to see whether this Mac is on another network. That asks nobody. */
const LOOK_MS = 20_000;
const RETRY_MS = 60_000;

/** Changes with the Wi-Fi network, a cable or a VPN. Never leaves this Mac. */
async function currentNetwork(): Promise<string> {
  const { gateway, iface } = parseRoute((await run("/sbin/route", ["-n", "get", "default"], 3000)).stdout);
  const own = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    // IPv6 addresses change by themselves every day.
    .filter((a) => !a.internal && a.family === "IPv4")
    .map((a) => a.address);
  return [gateway, iface, ...own.sort()].join(" ");
}

async function ask(service: IpService, network: string): Promise<PublicIp | undefined> {
  const [v4, v6] = await Promise.all(
    ([4, 6] as const).map(async (v) => parseAnswer((await run("/usr/bin/curl", curlArgs(service, v), 8000)).stdout, v)),
  );
  if (!v4.ip && !v6.ip) return undefined;
  return { service, at: Date.now(), network, v4: v4.ip, v6: v6.ip, country: v4.country ?? v6.country };
}

/** Nothing is asked without a `service`, which only the user can choose. Kept for 15 minutes on the same network. */
export function usePublicIp(service: IpService | undefined, active: boolean): PublicIpState | undefined {
  const [state, setState] = useState<PublicIpState>();
  useEffect(() => {
    if (!service || !active) return;
    let on = true;
    let busy = false;
    let known: PublicIp | undefined;
    let failedAt = 0;
    const look = async () => {
      if (busy) return;
      busy = true;
      try {
        known ??= JSON.parse((await LocalStorage.getItem<string>(KEY)) ?? "null") ?? undefined;
        const network = await currentNetwork();
        if (!on) return;
        if (isFresh(known, service, network, Date.now())) return setState({ service, ip: known });
        // An address from another network or service would be wrong, so it goes at once.
        if (known && (known.network !== network || known.service !== service)) setState({ service });
        if (Date.now() - failedAt < RETRY_MS) return;
        const ip = await ask(service, network);
        if (!on) return;
        failedAt = ip ? 0 : Date.now();
        if (ip) {
          known = ip;
          await LocalStorage.setItem(KEY, JSON.stringify(ip));
        }
        setState({ service, ip, failed: !ip });
      } catch {
        if (on) setState({ service, failed: true });
      } finally {
        busy = false;
      }
    };
    void look();
    const timer = setInterval(look, LOOK_MS);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [service, active]);
  return service && active ? state : undefined;
}
