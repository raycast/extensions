import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { diaryURL, recentWatches, watchDate } from "../diary-data";
import { Command, Launch, Settings, useDiary } from "../diary-actions";

export default function RecentWatches() {
  const { user, data, isLoading, error, revalidate, setup } = useDiary();
  const { entries, emptyState, showingSaved } = recentWatches({
    user,
    data,
    error,
    setup,
  });

  const refresh = user && (
    <Action
      title="Refresh Diary"
      icon={Icon.ArrowClockwise}
      onAction={async () => {
        await revalidate();
      }}
    />
  );
  const actions = (
    <ActionPanel>
      {!user && <Settings />}
      {!entries.length && refresh}
      <Launch name={Command.Films} />
      {user && <Launch name={Command.Diary} />}
      {user && (
        <Action.OpenInBrowser title="Open Full Diary" url={diaryURL(user)} />
      )}
      {!!entries.length && refresh}
      {user && <Settings />}
    </ActionPanel>
  );

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={!!user && isLoading}
      actions={actions}
    >
      <Widget.EmptyState {...emptyState} />
      {entries.map((entry) => (
        <Widget.List.Item
          key={entry.link}
          id={entry.link}
          title={entry.title}
          icon={entry.poster || Icon.FilmStrip}
          subtitle={
            showingSaved
              ? `Saved · ${watchDate(entry.date)}`
              : watchDate(entry.date)
          }
          accessories={[
            ...(showingSaved
              ? [
                  {
                    icon: { source: Icon.Warning, tintColor: Color.Orange },
                    tooltip: "Refresh failed. Showing saved watches.",
                  },
                ]
              : []),
            ...(entry.rating
              ? [{ text: { value: entry.rating, color: Color.Green } }]
              : []),
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Diary Entry" url={entry.link} />
              <Action.OpenInBrowser title="Open Film" url={entry.film} />
              <Launch name={Command.Films} />
              <Launch name={Command.Diary} />
              {refresh}
              <Settings />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
