import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { limitText, sessionEnd, sessionKind, sessionName } from "../format";
import { IntegrationOffError, bastionURL, loadBastion } from "../status";

/** The most limits shown when no session runs. */
const mostLimits = 3;

/** How often a card on screen reads Bastion's status again. The manifest's `interval` refreshes hidden cards only. */
const refreshMilliseconds = 30_000;

export default function BastionStatus() {
  const { data, error, isLoading, revalidate } = usePromise(loadBastion);

  useEffect(() => {
    const timer = setInterval(revalidate, refreshMilliseconds);
    return () => clearInterval(timer);
  }, [revalidate]);

  const startPreset = (
    <Action
      title="Start Preset"
      icon={Icon.Play}
      onAction={() => launchCommand({ name: "start-preset", type: LaunchType.UserInitiated })}
    />
  );
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  // One template for every state, so the card keeps its type as Bastion's state comes and goes.
  if (error) {
    return (
      <Widget.List
        isLoading={isLoading}
        actions={
          <ActionPanel>
            {refresh}
            <Action.OpenInBrowser title="Get Bastion" url={bastionURL} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState
          title={error instanceof IntegrationOffError ? "Bastion is not set up" : "Bastion's status is unreadable"}
          subtitle={error.message}
        />
      </Widget.List>
    );
  }

  const session = data?.status.session;
  const limits = session ? [] : (data?.status.limits.slice(0, mostLimits) ?? []);
  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {startPreset}
          {refresh}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No session" subtitle="No limits today" />
      {session && (
        <Widget.List.Item
          title={sessionName(session)}
          subtitle={sessionKind(session)}
          accessories={[{ text: sessionEnd(session) }]}
        />
      )}
      {limits.map((limit, index) => (
        // Limit names can repeat, and these rows have no actions, so they need no stable id.
        <Widget.List.Item
          key={`${index}-${limit.name}`}
          title={limit.name}
          accessories={[{ text: limitText(limit) }]}
        />
      ))}
    </Widget.List>
  );
}
