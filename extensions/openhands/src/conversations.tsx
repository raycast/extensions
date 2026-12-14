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
import { useState } from "react";
import {
  approval,
  baseURL,
  link,
  page,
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
};
const settings = () => getPreferenceValues<Preferences>();

function search(filter: Filter) {
  return async ({ cursor }: { page: number; cursor?: string }) => {
    const config = settings();
    if (config.canvas) baseURL(config.canvas);
    return page(config, filter, cursor);
  };
}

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
  const { data, error, isLoading, pagination, revalidate } = usePromise(
    search,
    [filter],
    { onError: () => undefined },
  );
  const empty = {
    all: "No Active Conversations",
    [approval]: "No Approvals Needed",
    running: "No Running Agents",
  }[filter];
  return (
    <List
      isLoading={isLoading}
      pagination={error ? undefined : pagination}
      filtering
      searchBarPlaceholder="Search by title, workspace or conversation ID…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Agent Status"
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
        >
          <List.Dropdown.Item
            value="all"
            title="All Conversations"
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
        </List.Dropdown>
      }
    >
      {!error && data?.length
        ? data.map((item) => {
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
                keywords={[item.id, item.workspace ?? "", status.label]}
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
                  : "Choose All Conversations to see other sessions.")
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
