import { Color, Icon, LaunchType, MenuBarExtra, launchCommand, open, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ApiError, api, dashboardLink, getSelectedTeam } from "./lib/api";
import { errorMessage } from "./lib/feedback";
import { serverProblems } from "./lib/format";
import { useScope } from "./lib/hooks";

/** To-Dos and alerts can be closed to a team or token. The rest of the menu still works then. */
async function optional<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return undefined;
    throw error;
  }
}

async function loadFleet() {
  const [team, overview, todos, alerts] = await Promise.all([
    getSelectedTeam(),
    api.overview(),
    optional(api.todos("pending")),
    optional(api.alerts({ unread: true, per_page: 1 })),
  ]);
  const count = (counts: Record<string, number>) => Object.values(counts).reduce((sum, value) => sum + value, 0);
  return {
    team: team?.name,
    servers: count(overview.counts.servers),
    sites: count(overview.counts.sites),
    problems: overview.servers.flatMap((server) => {
      const problems = serverProblems(server);
      return problems.length ? [{ uuid: server.uuid, name: server.name, text: problems.join(", ") }] : [];
    }),
    todos: todos?.counts.needs_attention,
    alerts: alerts?.unread_count,
  };
}

const launch = (name: string) => launchCommand({ name, type: LaunchType.UserInitiated });

export default function FleetStatus() {
  const scope = useScope();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { data, isLoading, error } = useCachedPromise(async (_scope: string) => loadFleet(), [scope?.key ?? ""], {
    execute: Boolean(scope),
    onError: () => undefined, // shown in the menu: a toast from the background would be noise
  });

  const problems = data?.problems ?? [];
  return (
    <MenuBarExtra
      isLoading={isLoading || !scope}
      icon={{ source: Icon.Cloud, tintColor: problems.length ? Color.Red : Color.PrimaryText }}
      title={problems.length ? String(problems.length) : undefined}
      tooltip="xCloud Fleet Status"
    >
      {error && (
        <MenuBarExtra.Section title="Could Not Refresh">
          <MenuBarExtra.Item title={errorMessage(error)} onAction={openExtensionPreferences} />
        </MenuBarExtra.Section>
      )}
      {data && (
        <MenuBarExtra.Section title={data.team ?? "xCloud"}>
          {problems.length === 0 && <MenuBarExtra.Item icon={Icon.CheckCircle} title="All servers are healthy" />}
          {problems.map((server) => (
            <MenuBarExtra.Item
              key={server.uuid}
              icon={{ source: Icon.Warning, tintColor: Color.Red }}
              title={server.name}
              subtitle={server.text}
              onAction={() => open(dashboardLink(`/server/${server.uuid}/dashboard`) ?? "")}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      {data && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            icon={Icon.HardDrive}
            title="Servers"
            subtitle={String(data.servers)}
            onAction={() => launch("search-servers")}
          />
          <MenuBarExtra.Item
            icon={Icon.Globe}
            title="Sites"
            subtitle={String(data.sites)}
            onAction={() => launch("search-sites")}
          />
          {data.todos !== undefined && (
            <MenuBarExtra.Item
              icon={Icon.CheckList}
              title="To-Dos"
              subtitle={String(data.todos)}
              onAction={() => launch("view-todos")}
            />
          )}
          {data.alerts !== undefined && (
            <MenuBarExtra.Item
              icon={Icon.Bell}
              title="Unread Alerts"
              subtitle={String(data.alerts)}
              onAction={() => launch("view-alerts")}
            />
          )}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Switch Team" icon={Icon.TwoPeople} onAction={() => launch("switch-team")} />
        <MenuBarExtra.Item title="Open xCloud" icon={Icon.Cloud} onAction={() => open(dashboardLink("/") ?? "")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
