import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { dateKey, formatDuration } from "daily-karte";
import { getWidgetSession, signInWidget } from "../auth";
import { activityIcon, useLoad } from "../components";
import { FirestoreClient } from "../lib/firestore";
import { todayPresentation } from "../lib/presentation";

async function loadSummary() {
  const session = await getWidgetSession();
  if (!session) return null;
  const day = dateKey();
  return todayPresentation(await new FirestoreClient(session).day(day), day);
}

export default function DailySummary() {
  const { value: today, loading, error, refresh } = useLoad(loadSummary);
  if (error || today === null) {
    return (
      <Widget.List
        isLoading={loading}
        actions={
          <ActionPanel>
            {error ? (
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
            ) : (
              <Action
                title="Sign in with Google"
                icon={Icon.Person}
                onAction={async () => {
                  await signInWidget();
                  refresh();
                }}
              />
            )}
          </ActionPanel>
        }
      >
        {error ? (
          <Widget.EmptyState title="Couldn’t Load Activities" subtitle="Check your connection and try again" />
        ) : (
          <Widget.EmptyState title="Signed Out" subtitle="Sign in to Daily Karte with Google" />
        )}
      </Widget.List>
    );
  }
  if (!today) return <Widget.List isLoading />;

  const empty = today.entries.length === 0;
  const openToday = (
    <Action
      title="Open Today"
      icon={Icon.List}
      onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
    />
  );
  const record = (
    <Action
      title="Record Activity"
      icon={Icon.Plus}
      onAction={() => launchCommand({ name: "record-activity", type: LaunchType.UserInitiated })}
    />
  );

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={loading}
      actions={
        <ActionPanel>
          {empty ? record : openToday}
          {empty ? openToday : record}
          <Action
            title="Open This Week"
            icon={Icon.Calendar}
            onAction={() => launchCommand({ name: "this-week", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      {empty ? (
        <Widget.EmptyState title="No Activities Today" subtitle="Record your first activity" />
      ) : (
        <Widget.List.Item
          icon="icon.png"
          title="Today"
          subtitle={`${today.summary.count} ${today.summary.count === 1 ? "record" : "records"}`}
          accessories={[{ text: formatDuration(today.summary.totalMinutes), tooltip: "Total estimated duration" }]}
        />
      )}
      {/* Raycast allows 12 rows, including the daily total. */}
      {today.entries.slice(0, 11).map((entry) => (
        <Widget.List.Item
          key={entry.id}
          icon={activityIcon(entry)}
          title={entry.name}
          subtitle={new Date(entry.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          accessories={entry.duration === null ? [] : [{ text: formatDuration(entry.duration) }]}
        />
      ))}
    </Widget.List>
  );
}
