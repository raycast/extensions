import { Icon, MenuBarExtra } from "@raycast/api";
import { useFrecencySorting, usePromise } from "@raycast/utils";
import {
  Server,
  bestServers,
  refreshIfStale,
  connect,
  connectedIp,
  countryName,
  disconnect,
  flag,
  openConnect,
  recentCountries,
  serverByIp,
} from "./vpn";

export default function Command() {
  const { data, isLoading, revalidate } = usePromise(async () => {
    refreshIfStale();
    const [servers, ip, recent] = await Promise.all([
      bestServers().catch(() => [] as Server[]),
      connectedIp(),
      recentCountries(),
    ]);
    return {
      servers,
      ip,
      recent,
      current: ip ? await serverByIp(ip) : undefined,
    };
  });
  const { data: sorted, visitItem } = useFrecencySorting(data?.servers ?? [], {
    key: (s) => s.country,
    namespace: "countries",
  });
  const current = data?.current;
  // Your most recent countries first, then the ones you use most.
  const byCountry = new Map(sorted.map((s) => [s.country, s]));
  const shown = [
    ...new Set([
      ...(data?.recent ?? []).filter((c) => byCountry.has(c)),
      ...byCountry.keys(),
    ]),
  ]
    .slice(0, 6)
    .map((c) => byCountry.get(c)!);
  const go = (server: Server) => async () => {
    if (await connect(server)) visitItem(server);
    revalidate();
  };

  return (
    <MenuBarExtra
      // Connected: just the country's flag.
      icon={current ? undefined : data?.ip ? Icon.Lock : Icon.LockUnlocked}
      title={current ? flag(current.country) : undefined}
      tooltip={
        current
          ? `Proton VPN: ${countryName(current.country)} · ${current.name}`
          : "Proton VPN: off"
      }
      isLoading={isLoading}
    >
      {data?.ip ? (
        <MenuBarExtra.Section
          title={
            current
              ? `${countryName(current.country)} · ${current.name}`
              : "Connected"
          }
        >
          <MenuBarExtra.Item
            title="Disconnect"
            icon={Icon.Stop}
            onAction={async () => {
              await disconnect();
              revalidate();
            }}
          />
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Section title="Not connected" />
      )}
      {sorted[0] && (
        <MenuBarExtra.Section title="Connect">
          <MenuBarExtra.Item
            title="Fastest Server"
            subtitle={countryName(data!.servers[0].country)}
            icon={Icon.Bolt}
            onAction={go(data!.servers[0])}
          />
          {shown.map((s) => (
            <MenuBarExtra.Item
              key={s.country}
              title={`${flag(s.country)}  ${countryName(s.country)}`}
              subtitle={`${s.load}%`}
              onAction={go(s)}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={sorted[0] ? "All Countries…" : "Set Up Proton VPN…"}
          icon={Icon.Globe}
          onAction={openConnect}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
