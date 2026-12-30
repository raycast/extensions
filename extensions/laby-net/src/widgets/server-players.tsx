import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, openCommandPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import Service, { PlayerCountPoint } from "../service";

const service = new Service();
const number = new Intl.NumberFormat("en");
const MAX_SERVERS = 8;

interface ServerPlayers {
  serverName: string;
  title: string;
  directIp: string | undefined;
  points: PlayerCountPoint[];
}

async function loadServers(serverNames: string[]): Promise<ServerPlayers[]> {
  const featured = await service.getFeaturedServers();
  const servers =
    serverNames.length > 0
      ? serverNames.map((serverName) => {
          const match = featured.find((server) => server.serverName === serverName);
          return { serverName, title: match?.niceName ?? serverName, directIp: match?.directIp };
        })
      : [...featured]
          .sort((a, b) => b.playerCount - a.playerCount)
          .map((server) => ({ serverName: server.serverName, title: server.niceName, directIp: server.directIp }));
  const results = await Promise.allSettled(
    servers.slice(0, MAX_SERVERS).map(async (server) => {
      return { ...server, points: await service.getServerPlayerCount(server.serverName) };
    }),
  );
  const loaded = results
    .filter((result): result is PromiseFulfilledResult<ServerPlayers> => result.status === "fulfilled")
    .map((result) => result.value)
    .filter((server) => server.points.length > 0);
  const failure = results.find((result) => result.status === "rejected");

  if (loaded.length === 0 && failure) {
    throw failure.reason;
  }

  return loaded;
}

function trend(points: PlayerCountPoint[]): Widget.Accessory | undefined {
  const first = points[0].count;
  const last = points[points.length - 1].count;

  if (first <= 0) {
    return undefined;
  }

  const change = Math.round(((last - first) / first) * 100);
  return {
    text: { value: `${change > 0 ? "+" : ""}${change}%`, color: change < 0 ? Color.Red : Color.Green },
    tooltip: "Change over the last 24 hours",
  };
}

export default function ServerPlayers() {
  const preferences = getPreferenceValues<Preferences.Widgets.ServerPlayers>();
  const serverNames = [
    ...new Set(
      (preferences.servers ?? "")
        .split(",")
        .map((name) => name.trim().toLowerCase())
        .filter((name) => name !== ""),
    ),
  ];
  const {
    data: servers = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadServers, [serverNames], {
    keepPreviousData: true,
    onError: () => undefined,
  });
  const configure = <Action title="Choose Servers" icon={Icon.Gear} onAction={openCommandPreferences} />;

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          <Action.OpenInBrowser title="Open Servers on Laby.net" url="https://laby.net/servers" />
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load servers" : "No servers found"}
        subtitle={error ? "Check your connection and try again" : "Check the server names in the widget's settings"}
      />
      {servers.map((server) => {
        const latest = server.points[server.points.length - 1];
        const change = trend(server.points);
        return (
          <Widget.Charts.Item
            key={server.serverName}
            id={server.serverName}
            title={server.title}
            min={0}
            color={Color.Blue}
            points={server.points.map((point) => ({ time: point.time, value: point.count }))}
            accessories={[
              ...(change ? [change] : []),
              { text: number.format(latest.count), tooltip: "Players online" },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open on Laby.net" url={`https://laby.net/server/${server.serverName}`} />
                {server.directIp && <Action.CopyToClipboard title="Copy Server Address" content={server.directIp} />}
                {configure}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Charts>
  );
}
