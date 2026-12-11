import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatDate } from "date-fns";
import groupBy from "lodash.groupby";
import { useState } from "react";
import { getMatchdays, getMatches } from "./api";
import ErrorView from "./components/error_view";
import MatchdayView from "./components/matchday";
import SeasonDropdown, { useSeasons } from "./components/season_dropdown";
import { Matchday } from "./types";

export default function Fixture() {
  const seasons = useSeasons();
  const [selected, setSelected] = useState<string>();
  // The newest season until one is picked.
  const seasonId = selected ?? seasons.data?.[0]?.seasonId;
  const [matchday, setMatchday] = useState<Matchday>();

  const matchdays = usePromise(getMatchdays, [seasonId ?? ""], {
    execute: Boolean(seasonId),
    // Open on the first matchday still to be played, or the last one once the season is over.
    onData: (data) => {
      setMatchday(
        data.find((d) => d.matchdayStatus !== "Played") ??
          data[data.length - 1],
      );
    },
  });

  const matches = usePromise(
    getMatches,
    [seasonId ?? "", matchday?.matchSetId ?? ""],
    { execute: Boolean(seasonId && matchday) },
  );

  const categories = groupBy(matches.data, (m) =>
    m.isUnknownKickOffTime && m.status === "UPCOMING"
      ? "To be defined"
      : formatDate(m.matchDateUtc, "dd MMM yyyy"),
  );

  const days = matchdays.data ?? [];
  const index = matchday ? days.indexOf(matchday) : -1;
  const previous = index > 0 ? days[index - 1] : undefined;
  const next = index >= 0 ? days[index + 1] : undefined;

  const actionPanel = (
    <ActionPanel.Section title="Matchday">
      {previous && (
        <Action
          title={previous.name}
          icon={Icon.ArrowLeftCircle}
          onAction={() => setMatchday(previous)}
        />
      )}
      {next && (
        <Action
          title={next.name}
          icon={Icon.ArrowRightCircle}
          onAction={() => setMatchday(next)}
        />
      )}
    </ActionPanel.Section>
  );

  // The first request that failed, so the empty view can say what went wrong and try it again.
  const failure = seasons.error
    ? { title: "Couldn't Load the Seasons", request: seasons }
    : matchdays.error
      ? { title: "Couldn't Load the Matchdays", request: matchdays }
      : matches.error
        ? { title: "Couldn't Load the Matches", request: matches }
        : undefined;

  return (
    <List
      throttle
      isLoading={seasons.isLoading || matchdays.isLoading || matches.isLoading}
      navigationTitle={
        matchday
          ? `${matchday.name} | Fixtures & Results`
          : "Fixtures & Results"
      }
      searchBarAccessory={
        <SeasonDropdown
          seasons={seasons.data}
          selected={seasonId}
          onSelect={(id) => {
            // The dropdown also reports the season it already shows; only a new one resets the matchday.
            if (id === seasonId) return;
            setSelected(id);
            setMatchday(undefined);
          }}
        />
      }
    >
      {failure?.request.error && (
        <ErrorView
          title={failure.title}
          error={failure.request.error}
          onRetry={failure.request.revalidate}
        />
      )}
      {Object.entries(categories).map(([date, fixtures]) => {
        return (
          <MatchdayView
            date={date}
            fixtures={fixtures}
            key={date}
            actionPanel={actionPanel}
          />
        );
      })}
    </List>
  );
}
