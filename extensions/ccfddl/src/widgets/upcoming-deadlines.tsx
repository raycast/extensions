import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { loadDeadlines } from "../followed";

const localTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default function UpcomingDeadlines() {
  const [manual, setManual] = useState(false);
  const { data, isLoading, error, revalidate } = usePromise(loadDeadlines, [manual]);
  const unavailable = data?.unavailable ?? [];
  const failed = error || unavailable.length > 0;
  const deadlines = error ? [] : data?.deadlines;
  const warning = {
    icon: { source: Icon.ExclamationMark, tintColor: Color.Orange },
    tooltip: `Couldn’t load ${unavailable.join(", ")}.`,
  };

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Search CCF Conferences"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "search", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Reload Deadlines"
            icon={Icon.RotateClockwise}
            onAction={() => (manual ? revalidate() : setManual(true))}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          failed ? "Couldn’t load deadlines" : data?.following ? "No upcoming deadlines" : "No conferences followed"
        }
        subtitle={failed ? "Check your connection and reload." : "Follow a conference in Search CCF Conferences."}
      />
      {deadlines?.map(({ id, title, year, link, stage, time, stale }, index) => (
        <Widget.List.Item
          key={id}
          id={id}
          title={`${title} ${year}`}
          subtitle={stage}
          accessories={[
            ...(index === 0 && unavailable.length ? [warning] : []),
            ...(stale ? [{ text: { value: "Stale", color: Color.Orange }, tooltip: "The last refresh failed." }] : []),
            { text: localTime.format(time), tooltip: new Date(time).toLocaleString() },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Conference Website" url={link} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
