import { isIP } from "node:net";

export interface Host {
  id: string;
  primary_name?: string;
  active: boolean;
  l3connectivities?: { addr: string; active?: boolean }[];
}

export function devices(hosts: Host[]) {
  return hosts
    .filter((host) => host.active)
    .map((host) => {
      const addresses = (host.l3connectivities ?? [])
        .filter((ip) => ip.active !== false && isIP(ip.addr))
        .map((ip) => ip.addr);
      return {
        id: host.id,
        name: host.primary_name?.trim() || host.id,
        ips: [...new Set(addresses)].sort((a, b) => isIP(a) - isIP(b)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function restart(
  confirm: () => Promise<boolean>,
  reboot: () => Promise<unknown>,
  probe: () => Promise<string>,
  wait: () => Promise<void>,
  attempts = 60,
) {
  if (!(await confirm())) return "cancelled";
  await reboot();
  let disconnected = false;
  for (let i = 0; i < attempts; i++) {
    await wait();
    const state = await probe().catch(() => "unreachable");
    if (state !== "up") disconnected = true;
    else if (disconnected) return "online";
  }
  return "unconfirmed";
}
