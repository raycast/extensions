import { displayStatus } from "./groups";
import { sessionDetail } from "./session-detail";
import { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  type LaunchProps,
} from "@raycast/api";
import {
  ConfigureHarnessAction,
  InstallHooksAction,
  RemoveHooksAction,
  SessionActions,
} from "./actions";
import { cloudProviders } from "./cloud-harnesses";
import { harnesses, providers, type Provider } from "./harnesses";
import { sessionSourceLabel } from "./session-navigation";
import {
  age,
  sessionPreview,
  statuses,
  statusIcon,
  statusOrder,
} from "./status";
import { useSessions } from "./use-sessions";
import { schedulePreviewRead } from "./unread";

export default function Sessions({
  launchContext,
}: LaunchProps<{ launchContext: { previewId?: string } }>) {
  const [previewTarget, setPreviewTarget] = useState(launchContext?.previewId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(Boolean(previewTarget));
  const [search, setSearch] = useState("");
  const togglePreview = () => {
    setPreviewTarget(undefined);
    setShowPreview((visible) => !visible);
  };
  const {
    data,
    sessions: allSessions,
    cloudWarnings,
    error,
    isLoading,
    refresh,
    clearSession,
    clearReadSessions,
    isUnread,
    markRead,
    openSession,
  } = useSessions();
  const [filter, setFilter] = useState("all");
  const warnings: { message: string; provider?: Provider }[] = [
    ...(error ? [{ message: error }] : []),
    ...(data?.warnings ?? []).map((message) => ({ message })),
    ...cloudWarnings,
  ];
  const sessions = allSessions.filter(
    (item) =>
      filter === "all" ||
      (filter === "attention"
        ? ["attention", "error"].includes(item.status)
        : item.provider === filter),
  );
  // Ignore the temporary selection while a widget-launched preview loads.
  const previewedId = showPreview && !previewTarget ? selectedId : null;
  // Capture the result shown on selection. Polling must not read a later turn.
  useEffect(
    () => schedulePreviewRead(sessions, previewedId, markRead),
    [previewedId],
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={
        showPreview
          ? "Search sessions or press Space to hide preview"
          : "Search sessions or press Space to preview"
      }
      searchText={search}
      filtering
      onSearchTextChange={(value) => {
        if (value === " " && !search) togglePreview();
        else setSearch(value);
      }}
      isShowingDetail={showPreview}
      selectedItemId={
        sessions.some((item) => item.id === previewTarget)
          ? previewTarget
          : undefined
      }
      onSelectionChange={(id) => {
        setSelectedId(id);
        if (id === previewTarget) setPreviewTarget(undefined);
      }}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter sessions"
          value={filter}
          onChange={setFilter}
        >
          <List.Dropdown.Item title="All Agents" value="all" />
          <List.Dropdown.Item title="Needs Attention" value="attention" />
          {providers.map((provider) => (
            <List.Dropdown.Item
              key={provider}
              title={harnesses[provider].label}
              value={provider}
            />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.ComputerChip}
        title={error ? "Could not read agent sessions" : "No recent sessions"}
        description={
          error ||
          "Sessions active in the last 24 hours appear here. Start an agent to get going."
        }
        actions={
          <ActionPanel>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              onAction={refresh}
            />
            <InstallHooksAction refresh={refresh} />
          </ActionPanel>
        }
      />
      {warnings.length > 0 && (
        <List.Section title="Connection Issues">
          {warnings.map(({ message, provider }) => (
            <List.Item
              key={message}
              title={message}
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
              actions={
                <ActionPanel>
                  <Action
                    title="Retry"
                    icon={Icon.ArrowClockwise}
                    onAction={refresh}
                  />
                  {provider && <ConfigureHarnessAction provider={provider} />}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {statusOrder.map((status) => {
        const items = sessions.filter((item) => displayStatus(item) === status);
        if (!items.length) return null;
        return (
          <List.Section
            key={status}
            title={statuses[status].title}
            subtitle={`${items.length}`}
          >
            {items.map((item) => (
              <List.Item
                key={item.id}
                id={item.id}
                title={sessionPreview(item)}
                detail={
                  showPreview ? (
                    <List.Item.Detail
                      markdown={sessionDetail(
                        item,
                        sessionSourceLabel(item),
                        statuses[status].title,
                        age(item.updatedAt),
                      )}
                    />
                  ) : undefined
                }
                subtitle={
                  showPreview
                    ? undefined
                    : item.status === "attention" ||
                        (item.summary && item.summary !== item.title)
                      ? item.title
                      : item.cwd.split("/").filter(Boolean).at(-1) ||
                        item.sessionId.slice(0, 8)
                }
                keywords={[
                  item.title,
                  sessionSourceLabel(item),
                  item.cwd,
                  item.sessionId,
                  item.reason,
                  item.attentionDetail ?? "",
                  item.summary,
                  ...(item.workers ?? []).map((worker) => worker.title),
                ]}
                icon={statusIcon(displayStatus(item))}
                accessories={[
                  ...(isUnread(item)
                    ? [
                        {
                          text: { value: "●", color: Color.Blue },
                          tooltip: "Unread result",
                        },
                      ]
                    : []),
                  ...(showPreview
                    ? []
                    : [
                        {
                          text: sessionSourceLabel(item),
                          tooltip: `${sessionPreview(item)}\n${item.reason}\nSource: ${item.evidence}\n${item.cwd}\nSession: ${item.sessionId}`,
                        },
                        {
                          date: new Date(item.updatedAt * 1000),
                          tooltip: `Last signal ${age(item.updatedAt)}`,
                        },
                      ]),
                ]}
                actions={
                  <SessionActions
                    item={item}
                    togglePreview={togglePreview}
                    showingPreview={showPreview}
                    refresh={refresh}
                    clearSession={clearSession}
                    clearReadSessions={clearReadSessions}
                    markRead={isUnread(item) ? markRead : undefined}
                    openSession={openSession}
                  />
                }
              />
            ))}
          </List.Section>
        );
      })}
      {!isLoading && (
        <List.Section title="Tracking">
          {cloudProviders.map((provider) => (
            <List.Item
              key={provider}
              title={`${harnesses[provider].label} Settings`}
              subtitle={harnesses[provider].settingsHint}
              icon={Icon.Gear}
              actions={
                <ActionPanel>
                  <ConfigureHarnessAction provider={provider} />
                </ActionPanel>
              }
            />
          ))}
          <List.Item
            title={
              data?.hooksInstalled
                ? "Lifecycle Hooks Installed"
                : "Enable Approval & Question Tracking"
            }
            subtitle={
              data?.hooksInstalled
                ? "Local approval and question tracking"
                : "Adds local hooks and preserves existing hooks"
            }
            icon={Icon.Plug}
            actions={
              <ActionPanel>
                <InstallHooksAction refresh={refresh} />
                {data?.hooksInstalled && (
                  <RemoveHooksAction refresh={refresh} />
                )}
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
          {providers.map((provider) => {
            const { label, coverage } = harnesses[provider];
            return (
              coverage && (
                <List.Item
                  key={provider}
                  title={`${label} Coverage`}
                  subtitle={coverage}
                  icon={Icon.Info}
                />
              )
            );
          })}
          <List.Item
            title="Session Visibility"
            subtitle="Needs You stays visible · recent activity: 24 hours · widget: first 12"
            icon={Icon.Clock}
          />
        </List.Section>
      )}
    </List>
  );
}
