import { displayStatus } from "../groups";
import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import {
  ClearReadAction,
  ConfigureHarnessAction,
  InstallHooksAction,
  OpenSessionsAction,
  SessionActions,
} from "../actions";
import { cloudProviders } from "../cloud-harnesses";
import { harnesses } from "../harnesses";
import { sessionSourceLabel } from "../session-navigation";
import { age, sessionPreview, statusIcon, statuses } from "../status";
import { useSessions } from "../use-sessions";

export default function AgentStatus() {
  const {
    data,
    sessions,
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
  const cloudWarning = cloudWarnings[0];
  const warning = error ?? cloudWarning?.message;
  const connectionTitle = cloudWarning
    ? `${harnesses[cloudWarning.provider].label} connection`
    : "Could not refresh local sessions";
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenSessionsAction />
          <ClearReadAction clearReadSessions={clearReadSessions} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={refresh}
          />
          <InstallHooksAction refresh={refresh} />
          {cloudProviders.map((provider) => (
            <ConfigureHarnessAction key={provider} provider={provider} />
          ))}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Unable to read sessions" : "No recent agent sessions"}
        subtitle={
          error
            ? "Open Agent Sessions to retry."
            : "Start an agent to get going."
        }
      />
      {warning && (data || sessions.length > 0 || cloudWarning) && (
        <Widget.List.Item
          id="refresh-error"
          title={error ? "Could not refresh local sessions" : connectionTitle}
          subtitle={cloudWarning?.message || "Open Agent Sessions to retry"}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <OpenSessionsAction />
            </ActionPanel>
          }
        />
      )}
      {sessions.slice(0, warning ? 11 : 12).map((item) => (
        <Widget.List.Item
          key={item.id}
          id={item.id}
          title={sessionPreview(item)}
          subtitle={
            item.status === "attention"
              ? `${sessionSourceLabel(item)} · ${item.title}`
              : sessionSourceLabel(item, displayStatus(item) !== "working")
          }
          icon={{
            value: statusIcon(displayStatus(item)),
            tooltip: `${sessionSourceLabel(item)} · ${item.title}\n${statuses[displayStatus(item)].title} · ${item.reason}`,
          }}
          accessories={[
            ...(isUnread(item)
              ? [
                  {
                    text: { value: "●", color: Color.Blue },
                    tooltip: "Unread result",
                  },
                ]
              : []),
            {
              text: {
                value:
                  item.workers?.length && displayStatus(item) === "working"
                    ? `${item.workers.length} worker${item.workers.length === 1 ? "" : "s"}`
                    : statuses[displayStatus(item)].title,
                color: statuses[displayStatus(item)].color,
              },
              tooltip: `${sessionPreview(item)}\n${item.reason} · ${age(item.updatedAt)}`,
            },
          ]}
          actions={
            <SessionActions
              item={item}
              refresh={refresh}
              clearSession={clearSession}
              clearReadSessions={clearReadSessions}
              markRead={isUnread(item) ? markRead : undefined}
              openSession={openSession}
            />
          }
        />
      ))}
    </Widget.List>
  );
}
