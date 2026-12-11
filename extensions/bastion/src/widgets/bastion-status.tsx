import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { limitText, sessionSubtitle, sessionTitle } from "../format";
import { IntegrationOffError, loadBastion } from "../status";

/** The most limits shown when no session runs. */
const mostLimits = 3;

export default function BastionStatus() {
  const { data, error, isLoading } = usePromise(loadBastion);
  const actions = (
    <ActionPanel>
      <Action
        title="Start Preset"
        icon={Icon.Play}
        onAction={() => launchCommand({ name: "start-preset", type: LaunchType.UserInitiated })}
      />
    </ActionPanel>
  );

  if (error) {
    return (
      <Widget.Status
        isLoading={false}
        title={error instanceof IntegrationOffError ? "Raycast is off in Bastion" : "Bastion's status is unreadable"}
        subtitle={error.message}
      />
    );
  }

  const session = data?.status.session;
  if (session) {
    const now = new Date();
    return (
      <Widget.Status
        isLoading={isLoading}
        title={sessionTitle(session, now)}
        subtitle={sessionSubtitle(session)}
        actions={actions}
      />
    );
  }

  const limits = data?.status.limits.slice(0, mostLimits) ?? [];
  return (
    <Widget.List isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title="No session" subtitle="No limits today" />
      {limits.length > 0 && <Widget.List.Item id="no-session" title="No session" />}
      {limits.map((limit, index) => (
        <Widget.List.Item
          key={`limit-${index}`}
          id={`limit-${index}`}
          title={limit.name}
          accessories={[{ text: limitText(limit) }]}
        />
      ))}
    </Widget.List>
  );
}
