import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  popToRoot,
} from "@raycast/api";
import { useFrecencySorting, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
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
  loadColor,
  msText,
  pings,
  provider,
  switchServer,
  serverByIp,
} from "./vpn";

export default function Command() {
  const { data: setup, revalidate } = usePromise(checkSetup);
  if (!setup) return <List isLoading />;
  if (!setup.ready) return <SetupView setup={setup} recheck={revalidate} />;
  return <Countries />;
}

function Countries() {
  const { data, error, isLoading, revalidate } = usePromise(async () => {
    const [servers, ip] = await Promise.all([bestServers(), connectedIp()]);
    return {
      servers,
      ip,
      current: ip ? await serverByIp(ip) : undefined,
    };
  });
  const servers = data?.servers ?? [];
  const best = servers[0];
  // Countries you never picked come alphabetically, as you look them up by name.
  const alphabetical = useMemo(
    () =>
      [...(data?.servers ?? [])].sort((a, b) =>
        countryName(a.country).localeCompare(countryName(b.country)),
      ),
    [data?.servers],
  );
  const { data: sorted, visitItem } = useFrecencySorting(alphabetical, {
    key: (s) => s.country,
    namespace: "countries",
  });
  const connectedCountry = data?.current?.country;
  // Each country's ping, in the list's order, filled in as they come (at most every 10 minutes).
  const [ms, setMs] = useState<Record<string, number>>();
  useEffect(() => {
    if (sorted.length) pings(sorted, setMs).then(setMs);
  }, [data]);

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
    </>
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search countries or cities"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={`Couldn't read ${provider().name}'s server list`}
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
          {data?.ip && connectedCountry && (
            <List.Item
              title={`Switch Server in ${countryName(connectedCountry)}`}
              subtitle={`Now ${data.current?.name} · ${data.current?.load}% load`}
              icon={Icon.Shuffle}
              actions={
                <ActionPanel>
                  <Action
                    title="Switch Server"
                    icon={Icon.Shuffle}
                    onAction={async () => {
                      await switchServer(data.ip, connectedCountry);
                      revalidate();
                    }}
                  />
                  {common}
                </ActionPanel>
              }
            />
          )}
          <List.Item
            title="Fastest Server"
            subtitle={`${countryName(best.country)} · ${best.name}`}
            icon={Icon.Bolt}
            accessories={speed(best, ms)}
            actions={
              <ActionPanel>
                <Action title="Connect" icon={Icon.Bolt} onAction={go(best)} />
                {common}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Countries">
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
              ...speed(s, ms),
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

/** The server's ping; its load too when high enough to slow you down, or not pinged yet. */
function speed(s: Server, ms?: Record<string, number>): List.Item.Accessory[] {
  const text = msText(ms?.[s.ip]);
  return [
    ...(text ? [{ text, tooltip: "Ping" }] : []),
    ...(s.load >= 80 || !text
      ? [
          {
            tag: { value: `${s.load}%`, color: loadColor(s.load) },
            tooltip: "Load",
          },
        ]
      : []),
  ];
}
