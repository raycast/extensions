import { useEffect, useState } from "react";
import { Action, ActionPanel, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { format } from "date-fns";
import { API_HEADERS, BASE_API_URL } from "../constants";
import { Race, ScheduleResponse } from "../types";
import { formatDateTime, getFlag, getRaceDates } from "../utils";

// Raycast shows 3, 6 or 9 rows depending on the card size and leaves the rest for later pages,
// so sessions are ordered by importance: narrow cards still show the race and qualifying.
const SESSION_IMPORTANCE = [
  "Race",
  "Qualifying",
  "Sprint",
  "Sprint Qualifying",
  "First Practice",
  "Second Practice",
  "Third Practice",
];

// A session counts as finished this long after its start, so it stays on the card while it's live.
const RACE_DURATION = 2 * 60 * 60 * 1000;
const SESSION_DURATION = 60 * 60 * 1000;

const sessionEnd = (title: string, start: Date) =>
  start.getTime() + (title === "Race" ? RACE_DURATION : SESSION_DURATION);

const raceStart = (race: Race) => new Date(race.time ? `${race.date}T${race.time}` : `${race.date}T23:59:59Z`);

const findNextRace = (races: Race[], now: number) => races.find((race) => sessionEnd("Race", raceStart(race)) > now);

export default function NextRaceWidget() {
  const { timeFormat } = getPreferenceValues<Preferences.Widgets.NextRace>();
  const [now, setNow] = useState(() => Date.now());

  // While the card is visible the widget keeps running, so drop finished sessions as time passes.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const { data, isLoading, error, revalidate } = useFetch<ScheduleResponse>(`${BASE_API_URL}/f1/current.json`, {
    headers: API_HEADERS,
    // Widgets can't show toasts on their own, so the card shows the error instead.
    onError: () => {},
  });

  const race = findNextRace(data?.MRData.RaceTable.Races ?? [], now);
  const sessions = race
    ? getRaceDates(race)
        .filter(([title, start]) => sessionEnd(title, start) > now)
        .sort(([a], [b]) => SESSION_IMPORTANCE.indexOf(a) - SESSION_IMPORTANCE.indexOf(b))
    : [];

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Race Schedule"
            icon={Icon.Calendar}
            onAction={() => launchCommand({ name: "schedule", type: LaunchType.UserInitiated })}
          />
          {race && (
            <Action.OpenInBrowser
              title="View on Wikipedia.org"
              url={race.url || race.Circuit.url}
              icon="wikipedia.png"
            />
          )}
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load the schedule" subtitle="Check your connection and reload" />
      ) : (
        <Widget.EmptyState title="No upcoming races" subtitle="The season is over" />
      )}
      {race &&
        sessions.map(([title, start]) => (
          <Widget.List.Item
            key={title}
            // The race row is named after the Grand Prix, with the country's flag.
            title={title === "Race" ? `${getFlag(race.Circuit.Location.country)} ${race.raceName}` : title}
            accessories={[
              {
                text: format(start, `E, ${timeFormat}`),
                tooltip: formatDateTime(start),
              },
            ]}
          />
        ))}
    </Widget.List>
  );
}
