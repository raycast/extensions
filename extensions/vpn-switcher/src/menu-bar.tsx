import {
  Color,
  Icon,
  Keyboard,
  LocalStorage,
  MenuBarExtra,
} from "@raycast/api";
import { useCachedPromise, useFrecencySorting } from "@raycast/utils";
import {
  Server,
  bestServers,
  connect,
  connectedIp,
  connecting,
  countryName,
  disconnect,
  flag,
  flagIcon,
  loadColor,
  msText,
  onMenuBarChange,
  openConnect,
  pings,
  provider,
  recentCountries,
  switchServer,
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
  // Cached, so the last state shows at once while the menu bar reloads.
  const { data, isLoading, revalidate } = useCachedPromise(async () => {
    const [servers, ip, recent, connectedAt, pending] = await Promise.all([
      bestServers().catch(() => [] as Server[]),
      connectedIp(),
      recentCountries(),
      LocalStorage.getItem<number>("connectedAt"),
      connecting(),
    ]);
    const current = ip ? await serverByIp(ip) : undefined;
    const badge =
      pending && pending !== current?.country
        ? await flagIcon(pending, true).catch(() => undefined)
        : current
          ? await flagIcon(current.country).catch(() => undefined)
          : undefined;
    return { servers, ip, recent, connectedAt, current, badge };
  }, []);
  // Connecting or disconnecting from this menu redraws it in place.
  onMenuBarChange(revalidate);
  const { data: sorted, visitItem } = useFrecencySorting(data?.servers ?? [], {
    key: (s) => s.country,
    namespace: "countries",
  });
  const servers = data?.servers ?? [];
  const current = data?.current;
  const best = servers[0];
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
  // The shown countries' pings (at most every 10 minutes); All Countries shows load.
  const { data: ms, isLoading: pinging } = useCachedPromise(pings, [shown], {
    execute: shown.length > 0,
  });
  const alphabetical = [...servers].sort((a, b) =>
    countryName(a.country).localeCompare(countryName(b.country)),
  );
  const go = (server: Server) => async () => {
    if (await connect(server)) visitItem(server);
  };
  const countryItem = (s: Server, shortcut?: Keyboard.Shortcut) => (
    <MenuBarExtra.Item
      key={s.country}
      icon={dot(s.load)}
      title={`${flag(s.country)}  ${countryName(s.country)}`}
      // Ping; load too when it's high enough to slow you down.
      subtitle={[
        msText(ms?.[s.ip]) ?? `${s.load}%`,
        s.load >= 80 && msText(ms?.[s.ip]) && `${s.load}%`,
      ]
        .filter(Boolean)
        .join(" · ")}
      tooltip={`${s.name}${s.city ? ` · ${s.city}` : ""}`}
      shortcut={shortcut}
      onAction={go(s)}
    />
  );

  return (
    <MenuBarExtra
      // The provider's own glyph; the country's flag in a badge when connected (dimmed while connecting).
      icon={
        data?.badge
          ? { source: data.badge }
          : {
              source: `${provider().id}-${data?.ip ? "on" : "off"}.png`,
              tintColor: Color.PrimaryText,
            }
      }
      tooltip={
        current
          ? `${provider().name}: ${countryName(current.country)} · ${current.name}`
          : `${provider().name}: off`
      }
      isLoading={isLoading || pinging}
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
            {current && (
              <MenuBarExtra.Item
                icon={Icon.Shuffle}
                title={`Switch Server in ${countryName(current.country)}`}
                shortcut={{ modifiers: ["cmd"], key: "]" }}
                onAction={() => switchServer(data.ip, current.country)}
              />
            )}
            <MenuBarExtra.Item
              icon={Icon.Stop}
              title="Disconnect"
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={disconnect}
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
            subtitle={[
              `${flag(best.country)} ${countryName(best.country)}`,
              msText(ms?.[best.ip]),
            ]
              .filter(Boolean)
              .join(" · ")}
            shortcut={{ modifiers: ["cmd"], key: "0" }}
            onAction={go(best)}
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
          title={
            servers[0] ? "Search Countries…" : `Set Up ${provider().name}…`
          }
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={openConnect}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
