import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { diaryURL, watchDate } from "../diary-data";
import { Command, Launch, Settings, useDiary } from "../diary-actions";

export default function RecentWatches() {
  const { user, data, isLoading, error, revalidate, setup } = useDiary();
  const actions = (
    <ActionPanel>
      <Launch name={Command.Films} />
      <Launch name={Command.Diary} />
      {user && (
        <Action.OpenInBrowser title="Open Full Diary" url={diaryURL(user)} />
      )}
      {user && (
        <Action
          title="Refresh Diary"
          icon={Icon.ArrowClockwise}
          onAction={async () => {
            await revalidate();
          }}
        />
      )}
      <Settings />
    </ActionPanel>
  );
  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={!!user && isLoading}
      actions={actions}
    >
      <Widget.List.Item
        id="search"
        title="Search movies"
        icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Green }}
        actions={actions}
      />
      {!user ? (
        <Widget.List.Item
          id="setup"
          title={setup}
          icon={Icon.Person}
          actions={
            <ActionPanel>
              <Settings />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <Widget.List.Item
            id="diary"
            icon={Icon.Book}
            title={
              error
                ? "Diary unavailable"
                : data?.length
                  ? "My diary"
                  : "No recent entries"
            }
            subtitle={user}
            actions={
              <ActionPanel>
                <Launch name={Command.Diary} />
                <Action.OpenInBrowser
                  title="Open Full Diary"
                  url={diaryURL(user)}
                />
              </ActionPanel>
            }
          />
          {data?.slice(0, 10).map((entry) => (
            <Widget.List.Item
              key={entry.link}
              id={entry.link}
              title={entry.title}
              icon={entry.poster || Icon.FilmStrip}
              subtitle={watchDate(entry.date)}
              accessories={
                entry.rating
                  ? [{ text: { value: entry.rating, color: Color.Green } }]
                  : []
              }
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Open Diary Entry"
                    url={entry.link}
                  />
                  <Action.OpenInBrowser title="Open Film" url={entry.film} />
                  <Launch name={Command.Films} />
                </ActionPanel>
              }
            />
          ))}
        </>
      )}
    </Widget.List>
  );
}
