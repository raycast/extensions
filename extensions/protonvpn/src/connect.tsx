import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  popToRoot,
} from "@raycast/api";
import { useFrecencySorting, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { SetupView } from "./setup";
import {
  Server,
  bestServers,
  checkSetup,
  connect,
  connectedIp,
  countryName,
  disconnect,
  flag,
  loadsAgeMinutes,
  refreshIfStale,
  refreshLoads,
  serverByIp,
} from "./vpn";

export default function Command() {
  const { data: setup, revalidate } = usePromise(checkSetup);
  if (!setup) return <List isLoading />;
  if (!setup.ready) return <SetupView setup={setup} recheck={revalidate} />;
  return <Countries />;
}

const loadColor = (load: number) =>
  load < 50 ? Color.Green : load < 80 ? Color.Yellow : Color.Red;

function Countries() {
  const { data, error, isLoading, revalidate } = usePromise(async () => {
    const [servers, ip] = await Promise.all([bestServers(), connectedIp()]);
    return {
      servers,
      ip,
      current: ip ? await serverByIp(ip) : undefined,
      age: loadsAgeMinutes(),
      refreshing: refreshIfStale(),
    };
  });
  const servers = data?.servers ?? [];
  const { data: sorted, visitItem } = useFrecencySorting(servers, {
    key: (s) => s.country,
    namespace: "countries",
  });
  const connectedCountry = data?.current?.country;

  const go = (server: Server) => async () => {
    if (await connect(server)) visitItem(server);
    revalidate();
  };
  const off = async () => {
    await disconnect();
    await popToRoot();
  };
  const common = (
    <>
      {data?.ip && (
        <Action
          title="Disconnect"
          icon={Icon.Stop}
          shortcut={{ modifiers: ["cmd"], key: "d" }}
          onAction={off}
        />
      )}
      <Action
        title="Refresh Server Loads"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={async () => {
          await refreshLoads();
          revalidate();
        }}
      />
    </>
  );
  // The Proton app refreshes loads a few seconds after it opens.
  useEffect(() => {
    if (!data?.refreshing) return;
    const timer = setTimeout(revalidate, 8000);
    return () => clearTimeout(timer);
  }, [data?.refreshing]);
  const stale = data?.refreshing
    ? "Refreshing server loads…"
    : data && data.age > 60
      ? `Loads from ${Math.round(data.age / 60)} h ago. Press ⌘R to refresh them`
      : undefined;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search countries or cities"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't read Proton's server list"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : (
        !isLoading &&
        servers.length === 0 && (
          <List.EmptyView
            icon={Icon.Globe}
            title="No servers yet"
            description="Sign in to the Proton VPN app so it can download the server list"
            actions={
              <ActionPanel>
                <Action.Open
                  title="Open Proton VPN"
                  target="/Applications/ProtonVPN.app"
                />
              </ActionPanel>
            }
          />
        )
      )}
      {servers[0] && (
        <List.Section
          title={
            data?.ip
              ? connectedCountry
                ? `Connected to ${countryName(connectedCountry)}`
                : "Connected"
              : "Quick Connect"
          }
        >
          {data?.ip && (
            <List.Item
              title="Disconnect"
              icon={{ source: Icon.Lock, tintColor: Color.Green }}
              actions={
                <ActionPanel>
                  <Action title="Disconnect" icon={Icon.Stop} onAction={off} />
                </ActionPanel>
              }
            />
          )}
          <List.Item
            title="Fastest Server"
            subtitle={`${countryName(servers[0].country)} · ${servers[0].name}`}
            icon={Icon.Bolt}
            accessories={[
              {
                tag: {
                  value: `${servers[0].load}%`,
                  color: loadColor(servers[0].load),
                },
                tooltip: "Load",
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Connect"
                  icon={Icon.Bolt}
                  onAction={go(servers[0])}
                />
                {common}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Countries" subtitle={stale}>
        {sorted.map((s) => (
          <List.Item
            key={s.country}
            title={countryName(s.country)}
            subtitle={[s.city, s.name].filter(Boolean).join(" · ")}
            icon={flag(s.country)}
            keywords={[s.country, s.city ?? ""]}
            accessories={[
              ...(s.country === connectedCountry
                ? [{ tag: { value: "Connected", color: Color.Green } }]
                : []),
              {
                tag: { value: `${s.load}%`, color: loadColor(s.load) },
                tooltip: "Load of the fastest server",
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={`Connect to ${countryName(s.country)}`}
                  icon={Icon.Lock}
                  onAction={go(s)}
                />
                {common}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
