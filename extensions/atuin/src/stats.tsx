import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { AtuinMissingView, SearchHistory } from "./components/SearchHistory";
import { search, SyncStatus, tildify } from "./lib/atuin";
import { canSync, SyncAction, useAtuinPath, useSyncStatus } from "./lib/hooks";
import { bar, computeStats, Count, Period, periodStart } from "./lib/stats";

const PERIODS: { value: Period; title: string }[] = [
  { value: "day", title: "Last 24 Hours" },
  { value: "week", title: "Last 7 Days" },
  { value: "month", title: "Last 30 Days" },
  { value: "year", title: "Last 12 Months" },
  { value: "all", title: "All Time" },
];

export default function Command(props: LaunchProps<{ launchContext?: { period?: Period } }>) {
  const { atuinPath, error: pathError } = useAtuinPath();
  const { status, revalidate: revalidateStatus, isLoading: statusLoading } = useSyncStatus(atuinPath);
  const [period, setPeriod] = useCachedState<Period>("stats-period", "month");
  useEffect(() => {
    const launched = props.launchContext?.period;
    if (launched && PERIODS.some((p) => p.value === launched)) setPeriod(launched);
  }, []);

  const {
    data: entries = [],
    isLoading,
    error,
    revalidate,
    // Every run of every command: too big for Raycast's cache, so loaded fresh.
  } = usePromise((bin: string) => search(bin, { query: "", includeDuplicates: true }), [atuinPath ?? ""], {
    execute: Boolean(atuinPath),
  });
  const stats = useMemo(() => computeStats(entries, periodStart(period)), [entries, period]);
  const periodTitle = PERIODS.find((p) => p.value === period)?.title ?? "";
  const onSynced = () => {
    revalidate();
    revalidateStatus();
  };

  const common = (
    <ActionPanel.Section>
      {atuinPath && canSync(status) && <SyncAction atuinPath={atuinPath} onSynced={onSynced} />}
      <Action
        title="Refresh"
        icon={Icon.RotateClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onSynced}
      />
    </ActionPanel.Section>
  );

  const failRate = stats.withExit ? Math.round((stats.failed / stats.withExit) * 100) : null;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter statistics"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={period} onChange={(value) => setPeriod(value as Period)}>
          {PERIODS.map((p) => (
            <List.Dropdown.Item key={p.value} title={p.title} value={p.value} />
          ))}
        </List.Dropdown>
      }
    >
      {pathError ? (
        <AtuinMissingView error={pathError} />
      ) : error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Read History"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : isLoading ? null : (
        <List.EmptyView
          icon={Icon.BarChart}
          title={`No Commands in the ${periodTitle}`}
          description="Pick a longer period from the dropdown."
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      {!pathError && !error && stats.total > 0 && (
        <>
          <List.Section title="Overview" subtitle={periodTitle}>
            <List.Item
              icon={Icon.Terminal}
              title="Commands Run"
              accessories={[{ text: stats.total.toLocaleString() }]}
              actions={<ActionPanel>{common}</ActionPanel>}
            />
            <List.Item
              icon={Icon.Fingerprint}
              title="Unique Commands"
              accessories={[{ text: stats.unique.toLocaleString() }]}
              actions={<ActionPanel>{common}</ActionPanel>}
            />
            {failRate !== null && (
              <List.Item
                icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                title="Failed"
                subtitle={`of ${stats.withExit.toLocaleString()} with a known exit status`}
                accessories={[{ text: `${stats.failed.toLocaleString()} (${failRate}%)` }]}
                actions={<ActionPanel>{common}</ActionPanel>}
              />
            )}
            {stats.busiestDay && (
              <List.Item
                icon={Icon.Calendar}
                title="Busiest Day"
                subtitle={new Date(`${stats.busiestDay.name}T12:00:00`).toLocaleDateString(undefined, {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
                accessories={[{ text: `${stats.busiestDay.count.toLocaleString()} commands` }]}
                actions={<ActionPanel>{common}</ActionPanel>}
              />
            )}
            {stats.busiestHour && (
              <List.Item
                icon={Icon.Clock}
                title="Busiest Hour"
                subtitle={`${stats.busiestHour.name.padStart(2, "0")}:00–${stats.busiestHour.name.padStart(2, "0")}:59`}
                accessories={[{ text: `${stats.busiestHour.count.toLocaleString()} commands` }]}
                actions={<ActionPanel>{common}</ActionPanel>}
              />
            )}
            <SyncItem status={status} isLoading={statusLoading} common={common} />
          </List.Section>
          <CountSection title="Top Commands" counts={stats.topCommands} kind="command" common={common} />
          <CountSection title="Most Failing" counts={stats.topFailing} kind="command" common={common} red />
          <CountSection title="Busiest Folders" counts={stats.topFolders} kind="folder" common={common} />
        </>
      )}
    </List>
  );
}

function SyncItem(props: { status?: SyncStatus; isLoading: boolean; common: React.ReactNode }) {
  const { status } = props;
  if (!status || status.state === "logged-out") return null;
  const subtitle =
    status.state === "unknown"
      ? `Status unavailable: ${status.error}`
      : [status.username && `as ${status.username}`, status.address].filter(Boolean).join(" · ");
  return (
    <List.Item
      icon={{ source: Icon.ArrowClockwise, tintColor: status.state === "unknown" ? Color.Orange : Color.Green }}
      title="Sync"
      subtitle={subtitle}
      accessories={
        status.state === "logged-in" && status.lastSync
          ? [{ date: status.lastSync, tooltip: `Last synced ${status.lastSync.toLocaleString()}` }]
          : []
      }
      actions={<ActionPanel>{props.common}</ActionPanel>}
    />
  );
}

function CountSection(props: {
  title: string;
  counts: Count[];
  kind: "command" | "folder";
  common: React.ReactNode;
  red?: boolean;
}) {
  const max = props.counts[0]?.count ?? 0;
  if (props.counts.length === 0) return null;
  return (
    <List.Section title={props.title}>
      {props.counts.map((item, index) => (
        <List.Item
          key={item.name}
          icon={
            props.kind === "folder"
              ? Icon.Folder
              : { source: Icon.Terminal, tintColor: props.red ? Color.Red : Color.SecondaryText }
          }
          title={props.kind === "folder" ? tildify(item.name) : item.name}
          keywords={[String(index + 1)]}
          accessories={[
            { text: { value: bar(item.count, max), color: props.red ? Color.Red : Color.Green } },
            { text: item.count.toLocaleString() },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title={props.kind === "folder" ? "Search This Folder's History" : "Search History"}
                icon={Icon.MagnifyingGlass}
                target={
                  props.kind === "folder" ? (
                    <SearchHistory launch={{ cwd: item.name }} />
                  ) : (
                    <SearchHistory launch={{ query: item.name, exit: props.red ? "failure" : "all" }} />
                  )
                }
              />
              <Action.CopyToClipboard
                title={props.kind === "folder" ? "Copy Folder Path" : "Copy Command"}
                content={item.name}
              />
              {props.kind === "folder" && <Action.ShowInFinder path={item.name} />}
              {props.common}
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}
