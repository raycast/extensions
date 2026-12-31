import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as wip from "../oauth/wip";

async function fetchStreak() {
  await wip.authorizeInBackground();
  return wip.fetchStreakSummary();
}

export default function StreakWidget() {
  const { data, error, isLoading, revalidate } = useCachedPromise(fetchStreak, [], {
    keepPreviousData: true,
    // Widgets can't show toasts during a run, so the card shows the error instead.
    onError: () => {},
  });

  const needsSignIn = error instanceof wip.SignInRequired;
  const summary = needsSignIn ? undefined : data;

  const actions = (
    <ActionPanel>
      {needsSignIn ? (
        <Action
          title="Sign in to WIP"
          icon={Icon.Person}
          onAction={async () => {
            await wip.signIn();
            revalidate();
          }}
        />
      ) : (
        <Action
          title="Add Completed Todo"
          icon={Icon.CheckCircle}
          onAction={() => launchCommand({ name: "done", type: LaunchType.UserInitiated })}
        />
      )}
      <Action.OpenInBrowser title="Open WIP" url={summary?.url ?? "https://wip.co"} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {needsSignIn ? (
        <Widget.EmptyState title="Sign in to WIP" subtitle="Connect your account to see your streak." />
      ) : error ? (
        <Widget.EmptyState title="Couldn't Load Streak" subtitle="Check your connection and refresh." />
      ) : (
        <Widget.EmptyState title="Streak" subtitle="Loading…" />
      )}
      {summary && (
        <>
          <Widget.Stats.Item
            title={summary.streaking ? "Done Today" : "Not Done Today"}
            value={String(summary.streak)}
            fraction={summary.streaking ? 1 : 0}
            color={summary.streaking ? Color.Green : Color.Orange}
            isStale={Boolean(error)}
            tooltip={
              summary.streaking ? `${summary.streak} day streak, safe for today` : "Complete a todo to keep your streak"
            }
          />
          <Widget.Stats.Item title="Todos Today" value={String(summary.todayCount)} isStale={Boolean(error)} />
          <Widget.Stats.Item title="Best Streak" value={String(summary.bestStreak)} isStale={Boolean(error)} />
        </>
      )}
    </Widget.Stats>
  );
}
