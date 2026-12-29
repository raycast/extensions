import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  approval,
  baseURL,
  link,
  needsMoreResults,
  searchPage,
  searchTerms,
  type Conversation,
  type Filter,
} from "./client";

const statuses: Record<string, { label: string; icon: Icon; color: Color }> = {
  [approval]: {
    label: "Needs Approval",
    icon: Icon.Hourglass,
    color: Color.Orange,
  },
  running: { label: "Running", icon: Icon.Play, color: Color.Green },
  idle: { label: "Idle", icon: Icon.Circle, color: Color.SecondaryText },
  paused: { label: "Paused", icon: Icon.Pause, color: Color.Yellow },
  finished: { label: "Finished", icon: Icon.CheckCircle, color: Color.Blue },
  error: { label: "Error", icon: Icon.ExclamationMark, color: Color.Red },
  stuck: { label: "Stuck", icon: Icon.Warning, color: Color.Red },
  deleting: { label: "Deleting", icon: Icon.Trash, color: Color.SecondaryText },
};
const settings = () => getPreferenceValues<Preferences>();

function Actions({
  item,
  refresh,
  setup,
}: {
  item?: Conversation;
  refresh: () => void;
  setup?: boolean;
}) {
  const prefs = (
    <Action
      title="Configure OpenHands"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );
  const url = item ? link(settings(), item.id) : undefined;
  return (
    <ActionPanel>
      {setup && prefs}
      {item && url && (
        <>
          <Action.OpenInBrowser title="Open in OpenHands" url={url} />
          <Action.CopyToClipboard
            title="Copy Conversation Link"
            content={url}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy Conversation ID"
            content={item.id}
          />
        </>
      )}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {!setup && prefs}
    </ActionPanel>
  );
}

export default function Conversations({ initial }: { initial: Filter }) {
  const [filter, setFilter] = useState(initial);
  const [query, setQuery] = useState("");
  const abortable = useRef<AbortController | null>(null);
  const { data, error, isLoading, pagination, revalidate } = usePromise(
    (status: Filter) =>
      async ({ cursor }) => {
        const config = settings();
        if (config.canvas?.trim()) baseURL(config.canvas);
        return searchPage(config, status, cursor, abortable.current?.signal);
      },
    [filter],
    { abortable, onError: () => undefined },
  );
  const items = useMemo(() => {
    if (!data || error) return [];
    // A conversation can move between pages while the server is updating.
    const rows = Array.from(new Map(data.map((row) => [row.id, row])).values());
    if (filter === "archived") {
      rows.sort(
        (a, b) => (b.updated?.getTime() ?? 0) - (a.updated?.getTime() ?? 0),
      );
    }
    return rows;
  }, [data, error, filter]);
  const loadMore =
    pagination?.hasMore && needsMoreResults(items, query)
      ? pagination.onLoadMore
      : undefined;
  useEffect(() => {
    if (!isLoading && !error) loadMore?.();
  }, [isLoading, error, loadMore, data]);
  const empty = {
    all: "No Active Conversations",
    archived: "No Archived Conversations",
    [approval]: "No Approvals Needed",
    running: "No Running Agents",
  }[filter];
  return (
    <List
      isLoading={isLoading}
      pagination={error || loadMore ? undefined : pagination}
      filtering
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by title, workspace or conversation ID…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Agent Status"
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
        >
          <List.Dropdown.Item
            value="all"
            title="Active Conversations"
            icon={Icon.List}
          />
          <List.Dropdown.Item
            value={approval}
            title="Needs Approval"
            icon={Icon.Hourglass}
          />
          <List.Dropdown.Item
            value="running"
            title="Running"
            icon={Icon.Play}
          />
          <List.Dropdown.Item
            value="archived"
            title="Archived"
            icon={Icon.Tray}
          />
        </List.Dropdown>
      }
    >
      {items.length
        ? items.map((item) => {
            const status = statuses[item.status] ?? {
              label: item.status,
              icon: Icon.Circle,
              color: Color.SecondaryText,
            };
            return (
              <List.Item
                key={item.id}
                id={item.id}
                title={item.title}
                subtitle={item.workspace}
                keywords={searchTerms(item)}
                icon={{ source: status.icon, tintColor: status.color }}
                accessories={[
                  { tag: { value: status.label, color: status.color } },
                  ...(item.updated
                    ? [{ date: item.updated, tooltip: "Last updated" }]
                    : []),
                ]}
                actions={<Actions item={item} refresh={revalidate} />}
              />
            );
          })
        : !isLoading && (
            <List.EmptyView
              title={error ? "OpenHands Unavailable" : empty}
              description={
                error?.message ??
                (filter === "all"
                  ? "Start a conversation in OpenHands to see it here."
                  : "Choose Active Conversations to see other sessions.")
              }
              icon={
                error
                  ? Icon.ExclamationMark
                  : filter === approval
                    ? Icon.CheckCircle
                    : Icon.Message
              }
              actions={<Actions refresh={revalidate} setup={!!error} />}
            />
          )}
    </List>
  );
}
