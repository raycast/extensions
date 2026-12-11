import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatDate } from "date-fns";
import groupBy from "lodash.groupby";
import { useState } from "react";
import { getMatchdays, getMatches } from "./api";
import MatchdayView from "./components/matchday";
import SeasonDropdown from "./components/season_dropdown";
import { Matchday } from "./types";

export default function Fixture() {
  const [season, setSeason] = useState<string>();
  const [matchday, setMatchday] = useState<Matchday>();

  const { data: matchdays = [] } = usePromise(
    async (seasonId?: string) => (seasonId ? getMatchdays(seasonId) : []),
    [season],
    {
      // Open on the first matchday still to be played, or the last one once the season is over.
      onData: (data) => {
        setMatchday(
          data.find((d) => d.matchdayStatus !== "Played") ??
            data[data.length - 1],
        );
      },
    },
  );

  const { data: matches, isLoading } = usePromise(
    async (seasonId?: string, matchdayId?: string) =>
      seasonId && matchdayId ? getMatches(seasonId, matchdayId) : [],
    [season, matchday?.matchSetId],
  );

  const categories = groupBy(matches, (m) =>
    m.isUnknownKickOffTime && m.status === "UPCOMING"
      ? "To be defined"
      : formatDate(m.matchDateUtc, "dd MMM yyyy"),
  );

  const index = matchday ? matchdays.indexOf(matchday) : -1;
  const previous = index > 0 ? matchdays[index - 1] : undefined;
  const next = index >= 0 ? matchdays[index + 1] : undefined;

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

  return (
    <List
      throttle
      isLoading={isLoading || !season}
      navigationTitle={
        matchday
          ? `${matchday.name} | Fixtures & Results`
          : "Fixtures & Results"
      }
      searchBarAccessory={
        <SeasonDropdown selected={season} onSelect={setSeason} />
      }
    >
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
