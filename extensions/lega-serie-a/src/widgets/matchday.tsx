import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { getUpcomingMatches } from "../api";
import { Match } from "../types";
import { matchUrl } from "../utils";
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

const getMatchday = async () => byImportance(await getUpcomingMatches());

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

  if (match.status === "FINISHED") {
    return {
      title: formatScore(match),
      icon: { source: Icon.CheckCircle, tintColor: Color.Green },
      status: { value: "FT" },
    };
  }

  const fixture = `${match.home.acronymName} v ${match.away.acronymName}`;

  if (match.status !== "UPCOMING") {
    // Postponed, canceled, suspended or abandoned.
    return {
      title: fixture,
      icon: { source: Icon.XMarkCircle, tintColor: Color.Orange },
      status: {
        value: match.status.charAt(0) + match.status.slice(1).toLowerCase(),
      },
    };
  }

  const kickoff = getKickoffDate(match);

  return {
    title: fixture,
    icon: kickoff ? Icon.Calendar : Icon.Clock,
    status: { value: kickoff ? format(kickoff, "EEE HH:mm") : "TBC" },
  };
};

export default function Matchday() {
  const {
    data: matches = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getMatchday, [], widgetPromiseOptions);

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
              {
                text: status,
                tooltip: `${match.matchSet.name} · ${match.stadiumName}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Match Page"
                  url={matchUrl(match)}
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
