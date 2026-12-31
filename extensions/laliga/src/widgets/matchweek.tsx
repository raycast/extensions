import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { getCurrentSeason, getUpcomingMatches, isFinished, isLive } from "../api";
import { Match, Team } from "../types";
import { getMatchStatusIcon, getMatchUrl } from "../utils";
import {
  formatScore,
  getLiveStatus,
  OpenCommandAction,
  RefreshAction,
  useMatchRefresh,
  widgetPromiseOptions,
} from "../utils/widget";

// Narrow cards leave the last items out, so matches in play come first, then those still to come.
const rank = (match: Match) => (isLive(match) ? 0 : isFinished(match) ? 2 : 1);

// The sort is stable, so each group keeps the kick-off order.
const getMatchweekMatches = async (): Promise<Match[]> =>
  (await getUpcomingMatches(getCurrentSeason())).sort((a, b) => rank(a) - rank(b));

const shortName = (team: Team) => team.shortname || team.nickname;

const describe = (match: Match) => {
  if (isLive(match)) {
    return {
      title: formatScore(match, shortName),
      status: { value: getLiveStatus(match, true), color: Color.Red },
    };
  }

  if (isFinished(match)) {
    return { title: formatScore(match, shortName), status: { value: "FT" } };
  }

  return {
    title: `${shortName(match.home_team)} v ${shortName(match.away_team)}`,
    status: { value: match.date ? format(new Date(match.date), "EEE HH:mm") : "TBC" },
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
          <OpenCommandAction title="Open Fixtures & Results" icon={Icon.Calendar} command="result" />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {matches.map((match) => {
        const { title, status } = describe(match);

        return (
          <Widget.List.Item
            key={match.id}
            id={String(match.id)}
            title={title}
            icon={getMatchStatusIcon(match)}
            accessories={[{ text: status, tooltip: match.venue.name }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Match Center" url={getMatchUrl(match)} />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Matchday" : "No Matches to Come"}
        subtitle={error?.message ?? "The fixtures for next season aren't out yet."}
      />
    </Widget.List>
  );
}
