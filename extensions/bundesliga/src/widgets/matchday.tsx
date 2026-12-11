import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { getFixtures } from "../api";
import { Matchday as Match } from "../types/firebase";
import {
  BUNDESLIGA,
  formatScore,
  getKickoffDate,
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
const rank = (match: Match) => (isLive(match) ? 0 : isFinished(match) ? 2 : 1);

const getMatchdayMatches = async (): Promise<Match[]> => {
  const matches = await getFixtures(BUNDESLIGA);

  // The sort is stable, so each group keeps the kick-off order.
  return matches.sort((a, b) => rank(a) - rank(b));
};

const describe = (match: Match) => {
  const { home, away } = match.teams;

  if (isFinished(match)) {
    return { title: formatScore(match), status: { value: "FT" } };
  }

  if (isLive(match)) {
    return {
      title: formatScore(match),
      status: {
        value:
          match.matchStatus === "HALF"
            ? "HT"
            : match.minuteOfPlay?.minute
              ? `${match.minuteOfPlay.minute}'`
              : "Live",
        color: Color.Red,
      },
    };
  }

  const kickoff = getKickoffDate(match);

  return {
    title: `${home.threeLetterCode} v ${away.threeLetterCode}`,
    status: { value: kickoff ? format(kickoff, "EEE HH:mm") : "TBC" },
  };
};

const statusIcon = (match: Match) => {
  if (isLive(match)) return { source: Icon.Livestream, tintColor: Color.Red };
  if (isFinished(match))
    return { source: Icon.CheckCircle, tintColor: Color.Green };

  return getKickoffDate(match) ? Icon.Calendar : Icon.Clock;
};

export default function Matchday() {
  const {
    data: matches = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getMatchdayMatches, [], widgetPromiseOptions);

  useMatchRefresh(matches, revalidate);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction
            title="Open Fixtures & Results"
            icon={Icon.Calendar}
            command="result"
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
            icon={statusIcon(match)}
            accessories={[
              {
                text: status,
                tooltip: `${match.teams.home.nameFull} vs ${match.teams.away.nameFull}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Live Ticker"
                  url={getMatchUrl(match)}
                />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Matchday" : "No Matches to Come"}
        subtitle={
          error?.message ?? "The fixtures for next season aren't out yet."
        }
      />
    </Widget.List>
  );
}
