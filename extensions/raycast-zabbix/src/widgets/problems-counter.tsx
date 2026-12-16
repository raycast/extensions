import * as React from "react";
import { GetSeverityMeta } from "@ui/components/severity";
import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
} from "@raycast/api";
import { useProblemsData } from "./useProblemsData";
import { UpdateWarningItem } from "./update-warning";

export default function ProblemsCounterWidget(): React.JSX.Element {
  /* Hook: Problems Data (counter mode: every current problem) */
  const {
    ZabbixServer,
    SelectedZabbixServer,
    Data,
    Errors,
    IsLoading,
    ReloadData,
  } = useProblemsData("counter");

  /* Count Problems by Severity */
  const Counts = React.useMemo(() => {
    if (!Data) return undefined;

    const counts = new Map<number, number>();
    for (const item of Data) {
      const severity = item.lastEvent?.severity ?? 0;
      counts.set(severity, (counts.get(severity) ?? 0) + 1);
    }

    return counts;
  }, [Data]);

  /* Tiles: only severities with problems, Disaster first */
  const Tiles = React.useMemo(() => {
    if (!Counts) return undefined;

    return [...Counts.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([severity, count]) => ({
        meta: GetSeverityMeta(severity),
        count,
      }));
  }, [Counts]);

  /* Open Problems Command */
  const OpenProblems = React.useCallback(
    () =>
      launchCommand({
        name: "problems",
        type: LaunchType.UserInitiated,
      }),
    [],
  );

  /* Show Warning when some Servers failed but data is retained */
  const ShowWarning = React.useMemo(() => {
    return !!Errors?.length && !!Data?.length;
  }, [Errors, Data]);

  /* Empty State text */
  const EmptyState = React.useMemo(() => {
    if (!ZabbixServer?.length)
      return {
        title: "No Zabbix Server",
        subtitle:
          "Add a Zabbix Server from the Problems command to see your problems",
      };
    if (!SelectedZabbixServer)
      return {
        title: "No Server Selected",
        subtitle: "Select a Zabbix Server in the Problems command",
      };
    if (Errors?.length && !Data?.length)
      return {
        title: "Couldn't Load Problems",
        subtitle: `${Errors[0]!.name}: ${Errors[0]!.reason}`,
      };
    return {
      title: "Current Problems: 0",
      subtitle: "Enjoy the peace and quiet while it lasts! 🤫",
    };
  }, [ZabbixServer, SelectedZabbixServer, Errors, Data]);

  return (
    <Widget.List
      isLoading={IsLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Problems"
            icon={Icon.AppWindowList}
            onAction={OpenProblems}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={ReloadData}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={EmptyState.title}
        subtitle={EmptyState.subtitle}
      />
      {ShowWarning && Errors !== undefined && (
        <UpdateWarningItem errors={Errors} />
      )}
      {Tiles?.map(({ meta, count }) => (
        <Widget.List.Item
          key={meta.value}
          id={String(meta.value)}
          title={String(count)}
          subtitle={meta.name}
          icon={{
            value: { source: meta.icon, tintColor: meta.color },
            tooltip: meta.name,
          }}
          actions={
            <ActionPanel>
              <Action
                title="Open Problems"
                icon={Icon.AppWindowList}
                onAction={OpenProblems}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
