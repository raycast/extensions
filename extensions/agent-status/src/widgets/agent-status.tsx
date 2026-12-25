import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { OpenAgentSessions, SessionActions } from "../session-actions";
import { useSessionTitles } from "../session-catalog";
import {
  byPriority,
  conversationTitle,
  day,
  hideUntilNextUse,
  sessionTitle,
  sources,
  stateIcon,
  stateLabel,
  states,
  useSessions,
} from "../status";

export default function AgentStatusWidget() {
  const { sessions, loading, error, reload } = useSessions(day, true);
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
        const hasProject = Boolean(session.project || session.kind);
        const label =
          title ||
          (hasProject
            ? sessionTitle(session)
            : session.sessionRef
              ? `Untitled · ${session.sessionRef.slice(-6)}`
              : "Untitled Session");
        return (
          <Widget.List.Item
            key={session.id}
            id={session.id}
            title={label}
            subtitle={!title && !hasProject ? source : undefined}
            icon={{
              value: icon,
              tooltip: `${source} · ${title || "No saved conversation title"}`,
            }}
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
                <Action
                  title="Hide Until Next Use"
                  icon={Icon.EyeDisabled}
                  onAction={async () => {
                    try {
                      await hideUntilNextUse(session.id);
                      await reload();
                    } catch (error) {
                      await showFailureToast(error, {
                        title: "Could Not Hide Session",
                      });
                    }
                  }}
                />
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
