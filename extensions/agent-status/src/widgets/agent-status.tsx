import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { OpenAgentSessions, SessionActions } from "../session-actions";
import {
  byPriority,
  sessionTitle,
  sources,
  stateIcon,
  stateLabel,
  states,
  useSessions,
} from "../status";

export default function AgentStatusWidget() {
  const { sessions, loading, error, reload } = useSessions();
  const visible = sessions
    .filter(({ state }) => state !== "closed")
    .sort(byPriority)
    .slice(0, 3);

  return (
    <Widget.List
      isLoading={loading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <OpenAgentSessions />
          <Action
            title="Refresh Status"
            icon={Icon.ArrowClockwise}
            onAction={reload}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Status unavailable" : "No recent sessions"}
        subtitle={
          error
            ? "Use Refresh Status to try again"
            : "Open Agent Sessions to see tracked sessions"
        }
      />
      {visible.map((session) => (
        <Widget.List.Item
          key={session.id}
          id={session.id}
          title={sessionTitle(session)}
          subtitle={
            session.project || session.kind
              ? sources[session.surface]
              : undefined
          }
          icon={stateIcon(session.state)}
          accessories={[
            {
              text: {
                value: stateLabel(session),
                color: states[session.state].color,
              },
            },
          ]}
          actions={
            <ActionPanel>
              <SessionActions session={session} />
              <OpenAgentSessions />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
