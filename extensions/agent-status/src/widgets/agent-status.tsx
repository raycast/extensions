import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { OpenAgentSessions, SessionActions } from "../session-actions";
import { useSessionTitles } from "../session-catalog";
import {
  byPriority,
  conversationTitle,
  sources,
  stateIcon,
  stateLabel,
  states,
  useSessions,
} from "../status";

export default function AgentStatusWidget() {
  const { sessions, loading, error, reload } = useSessions();
  const titles = useSessionTitles();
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
      {visible.map((session) => {
        const title = conversationTitle(session, titles);
        const source = sources[session.surface];
        const icon = stateIcon(session.state);
        return (
          <Widget.List.Item
            key={session.id}
            id={session.id}
            title={title || session.kind || source}
            subtitle={!title && session.kind ? source : undefined}
            icon={
              title ? { value: icon, tooltip: `${source} · ${title}` } : icon
            }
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
                {title && (
                  <Action.CopyToClipboard
                    title="Copy Conversation Title"
                    content={title}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
