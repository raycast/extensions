import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { getUpcomingMatches } from "../api";
import { Match } from "../types";
import { getMatchUrl, isFinished } from "../utils";
import {
  byImportance,
  formatScore,
  getKickoffDate,
  getLiveStatus,
  isLive,
  OpenCommandAction,
  RefreshAction,
  useMatchRefresh,
  widgetPromiseOptions,
} from "../utils/widget";

const getGameWeek = async () => byImportance(await getUpcomingMatches());

const describe = (
  match: Match,
): { title: string; icon: Image.ImageLike; status: Widget.Text } => {
  if (isLive(match)) {
    return {
      title: formatScore(match),
      icon: { source: Icon.Livestream, tintColor: Color.Red },
      status: {
        value: getLiveStatus(match, { short: true }),
        color: Color.Red,
      },
    };
  }

  if (isFinished(match)) {
    return {
      title: formatScore(match),
      icon: { source: Icon.CheckCircle, tintColor: Color.Green },
      status: { value: "FT" },
    };
  }

  const kickoff = getKickoffDate(match);

  return {
    title: `${match.home.clubIdentity.trigram} v ${match.away.clubIdentity.trigram}`,
    icon: kickoff ? Icon.Calendar : Icon.Clock,
    status: { value: kickoff ? format(kickoff, "EEE HH:mm") : "TBC" },
  };
};

export default function GameWeek() {
  const {
    data: matches = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getGameWeek, [], widgetPromiseOptions);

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
        const { title, icon, status } = describe(match);

        return (
          <Widget.List.Item
            key={match.matchId}
            id={match.matchId}
            title={title}
            icon={icon}
            accessories={[
              { text: status, tooltip: `Game Week ${match.gameWeekNumber}` },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Match Sheet"
                  url={getMatchUrl(match)}
                />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Game Week" : "No Matches to Come"}
        subtitle={
          error?.message ?? "The fixtures for next season aren't out yet."
        }
      />
    </Widget.List>
  );
}
