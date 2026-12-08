import {
  Color,
  Icon,
  Keyboard,
  LocalStorage,
  MenuBarExtra,
} from "@raycast/api";
import { useFrecencySorting, usePromise } from "@raycast/utils";
import {
  Server,
  bestServers,
  connect,
  connectedIp,
  countryName,
  disconnect,
  flag,
  loadColor,
  openConnect,
  recentCountries,
  serverByIp,
} from "./vpn";

const dot = (load: number) => ({
  source: Icon.CircleFilled,
  tintColor: loadColor(load),
});

function since(time?: number) {
  if (!time) return undefined;
  const minutes = Math.floor((Date.now() - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `for ${minutes} min`;
  return `for ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default function Command() {
  const { data, isLoading, revalidate } = usePromise(async () => {
    const [servers, ip, recent, connectedAt] = await Promise.all([
      bestServers().catch(() => [] as Server[]),
      connectedIp(),
      recentCountries(),
      LocalStorage.getItem<number>("connectedAt"),
    ]);
    return {
      servers,
      ip,
      recent,
      connectedAt,
      current: ip ? await serverByIp(ip) : undefined,
    };
  });
  const { data: sorted, visitItem } = useFrecencySorting(data?.servers ?? [], {
    key: (s) => s.country,
    namespace: "countries",
  });
  const servers = data?.servers ?? [];
  const current = data?.current;
  // Your most recent countries first, then the ones you use most.
  const byCountry = new Map(sorted.map((s) => [s.country, s]));
  const shown = [
    ...new Set([
      ...(data?.recent ?? []).filter((c) => byCountry.has(c)),
      ...byCountry.keys(),
    ]),
  ]
    .filter((c) => c !== current?.country)
    .slice(0, 6)
    .map((c) => byCountry.get(c)!);
  const alphabetical = [...servers].sort((a, b) =>
    countryName(a.country).localeCompare(countryName(b.country)),
  );
  const go = (server: Server) => async () => {
    if (await connect(server)) visitItem(server);
    revalidate();
  };
  const countryItem = (s: Server, shortcut?: Keyboard.Shortcut) => (
    <MenuBarExtra.Item
      key={s.country}
      icon={dot(s.load)}
      title={`${flag(s.country)}  ${countryName(s.country)}`}
      subtitle={`${s.load}%`}
      tooltip={`${s.name}${s.city ? ` · ${s.city}` : ""}`}
      shortcut={shortcut}
      onAction={go(s)}
    />
  );

  return (
    <MenuBarExtra
      // Proton VPN's own status glyph (from its app), with the country's flag beside it when connected.
      icon={{
        source: data?.ip ? "proton-on.png" : "proton-off.png",
        tintColor: Color.PrimaryText,
      }}
      title={current ? flag(current.country) : undefined}
      tooltip={
        current
          ? `Proton VPN: ${countryName(current.country)} · ${current.name}`
          : "Proton VPN: off"
      }
      isLoading={isLoading}
    >
      <MenuBarExtra.Section>
        {data?.ip ? (
          <>
            <MenuBarExtra.Item
              icon={{ source: Icon.Lock, tintColor: Color.Green }}
              title={
                current
                  ? `${flag(current.country)}  ${countryName(current.country)} · ${current.name}`
                  : "Connected"
              }
              subtitle={[
                current?.load != null ? `${current.load}% load` : undefined,
                since(data.connectedAt),
              ]
                .filter(Boolean)
                .join(" · ")}
              onAction={openConnect}
            />
            <MenuBarExtra.Item
              icon={Icon.Stop}
              title="Disconnect"
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={async () => {
                await disconnect();
                revalidate();
              }}
            />
          </>
        ) : (
          <MenuBarExtra.Item
            icon={{ source: Icon.LockUnlocked, tintColor: Color.SecondaryText }}
            title="Not connected"
          />
        )}
      </MenuBarExtra.Section>
      {servers[0] && (
        <MenuBarExtra.Section title={data?.ip ? "Switch to" : "Connect to"}>
          <MenuBarExtra.Item
            icon={{ source: Icon.Bolt, tintColor: Color.Yellow }}
            title="Fastest Server"
            subtitle={`${flag(servers[0].country)} ${countryName(servers[0].country)}`}
            shortcut={{ modifiers: ["cmd"], key: "0" }}
            onAction={go(servers[0])}
          />
          {shown.map((s, i) =>
            countryItem(s, {
              modifiers: ["cmd"],
              key: String(i + 1) as Keyboard.KeyEquivalent,
            }),
          )}
          <MenuBarExtra.Submenu icon={Icon.Globe} title="All Countries">
            {alphabetical.map((s) => countryItem(s))}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          icon={Icon.MagnifyingGlass}
          title={servers[0] ? "Search Countries…" : "Set Up Proton VPN…"}
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={openConnect}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
