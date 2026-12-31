import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import {
  expectedSeasonId,
  getMatches,
  getMatchweekOf,
  getUpcomingMatches,
} from "../api";
import { competitions } from "../components/searchbar_competition";
import { Fixture } from "../types";
import {
  formatScore,
  getKickoffDate,
  getMatchStatusIcon,
  getMatchUrl,
  isFinished,
  isLive,
} from "../utils";
import {
  OpenCommandAction,
  RefreshAction,
  useMatchRefresh,
  widgetPromiseOptions,
} from "../utils/widget";

// Narrow cards leave the last items out, so matches in play come first, then those still to come.
const rank = (match: Fixture) =>
  isLive(match) ? 0 : isFinished(match) ? 2 : 1;

const getMatchweekMatches = async (): Promise<Fixture[]> => {
  const season = expectedSeasonId();
  const matchweek = getMatchweekOf(await getUpcomingMatches(season));
  if (!matchweek) return [];

  const { data } = await getMatches({
    competition: competitions[0].value,
    season,
    matchweek,
    _limit: 20,
  });

  // The sort is stable, so each group keeps the kick-off order.
  return data.sort((a, b) => rank(a) - rank(b));
};

const describe = (match: Fixture) => {
  if (match.period === "PreMatch") {
    return {
      title: `${match.homeTeam.abbr} v ${match.awayTeam.abbr}`,
      status: {
        value: format(
          getKickoffDate(match.kickoff, match.kickoffTimezone),
          "EEE HH:mm",
        ),
      },
    };
  }

  const title = formatScore(match);

  if (isFinished(match)) {
    return { title, status: { value: "FT" } };
  }

  return {
    title,
    status: {
      value: match.period === "HalfTime" ? "HT" : match.clock || "Live",
      color: Color.Red,
    },
  };
};

export default function Matchweek() {
  const {
    data: matches = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getMatchweekMatches, [], widgetPromiseOptions);

  useMatchRefresh(matches, revalidate);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction
            title="Open Fixtures"
            icon={Icon.Calendar}
            command="fixture"
          />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {matches.map((match) => {
        const { title, status } = describe(match);

        return (
          <Widget.List.Item
            key={match.matchId}
            id={match.matchId}
            title={title}
            icon={getMatchStatusIcon(match)}
            accessories={[{ text: status, tooltip: match.ground }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Match Centre"
                  url={getMatchUrl(match.matchId)}
                />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Matchweek" : "No Matches to Come"}
        subtitle={
          error?.message ?? "The fixtures for next season aren't out yet."
        }
      />
    </Widget.List>
  );
}
