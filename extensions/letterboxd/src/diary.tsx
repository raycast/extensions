import { Action, ActionPanel, List, Icon, Color, Keyboard } from "@raycast/api";
import { diaryURL, watchDate } from "./diary-data";
import { Command, Launch, Settings, useDiary } from "./diary-actions";

export default function Diary() {
  const { user, data, error, isLoading, setup, revalidate } = useDiary();
  const menu = (
    <>
      {user && (
        <Action.OpenInBrowser
          title="Open Full Diary"
          url={diaryURL(user)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      )}
      {user && (
        <Action
          title="Refresh Diary"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={async () => {
            await revalidate();
          }}
        />
      )}
      <Settings />
      <Launch name={Command.Films} />
    </>
  );
  return (
    <List
      isLoading={!!user && isLoading}
      searchBarPlaceholder="Filter recent watches by title or year"
    >
      <List.EmptyView
        icon={Icon.Book}
        title={
          !user
            ? setup
            : error
              ? "Couldn’t load your public feed"
              : data?.length
                ? "No matching watches"
                : "No recent watches"
        }
        description={
          error
            ? "Check your username and connection, or open your full diary."
            : undefined
        }
        actions={<ActionPanel>{menu}</ActionPanel>}
      />
      {user && (
        <List.Section
          title={error ? "Saved watches · refresh failed" : "Recent watches"}
          subtitle={"@" + user}
        >
          {data?.map((entry) => (
            <List.Item
              key={entry.link}
              title={entry.title}
              subtitle={entry.year}
              keywords={[entry.year, entry.date].filter(Boolean)}
              icon={entry.poster || Icon.FilmStrip}
              accessories={[
                ...(entry.rewatch
                  ? [{ icon: Icon.Repeat, tooltip: "Rewatch" }]
                  : []),
                { text: { value: entry.rating, color: Color.Green } },
                { text: watchDate(entry.date) },
              ]}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Open Diary Entry"
                    url={entry.link}
                  />
                  <Action.OpenInBrowser title="Open Film" url={entry.film} />
                  {menu}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
