import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { differenceInHours, format } from "date-fns";
import { expectedSeasonId, getUpcomingMatches } from "../api";
import { Fixture } from "../types";
import {
  formatScore,
  getKickoffDate,
  getMatchUrl,
  isFinished,
  isLive,
} from "../utils";
import {
  ANY_CLUB,
  OpenCommandAction,
  RefreshAction,
  useMatchRefresh,
  widgetPromiseOptions,
} from "../utils/widget";

// Closer than this, the card counts down to kick-off; further away, it shows the date.
const COUNTDOWN_HOURS = 24;

const getNextMatch = async (club: string): Promise<Fixture | null> => {
  const matches = await getUpcomingMatches(
    expectedSeasonId(),
    club === ANY_CLUB ? {} : { team: club },
  );

  return matches.find(isLive) ?? matches.find((m) => !isFinished(m)) ?? null;
};

export default function NextMatch() {
  const { club } = getPreferenceValues<Preferences.Widgets.NextMatch>();

  const {
    data: match,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getNextMatch, [club], widgetPromiseOptions);

  useMatchRefresh(match ? [match] : [], revalidate);

  const actions = (
    <ActionPanel>
      <OpenCommandAction
        title="Open Fixtures"
        icon={Icon.Calendar}
        command="fixture"
      />
      {match && (
        <Action.OpenInBrowser
          title="Open Match Centre"
          url={getMatchUrl(match.matchId)}
        />
      )}
      <RefreshAction onRefresh={revalidate} />
    </ActionPanel>
  );

  if (!match) {
    return (
      <Widget.Timer isLoading={isLoading} title="" actions={actions}>
        <Widget.EmptyState
          title={error ? "Couldn't Load Fixtures" : "No Upcoming Matches"}
          subtitle={
            error?.message ?? "The fixtures for next season aren't out yet."
          }
        />
      </Widget.Timer>
    );
  }

  const now = new Date();
  const kickoff = getKickoffDate(match.kickoff, match.kickoffTimezone);
  const fixture = `${match.homeTeam.shortName} vs ${match.awayTeam.shortName}`;

  if (isLive(match) || kickoff <= now) {
    const status =
      match.period === "HalfTime" ? "Half-time" : match.clock || "Kick-off";

    return (
      <Widget.Status
        isLoading={isLoading}
        title={formatScore(match)}
        subtitle={`${status} · ${match.ground}`}
        actions={actions}
      />
    );
  }

  if (differenceInHours(kickoff, now) >= COUNTDOWN_HOURS) {
    return (
      <Widget.Status
        isLoading={isLoading}
        title={fixture}
        subtitle={`${format(kickoff, "EEE d MMM, HH:mm")} · ${match.ground}`}
        actions={actions}
      />
    );
  }

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={fixture}
      subtitle={`${format(kickoff, "HH:mm")} · ${match.ground}`}
      endsAt={kickoff}
      actions={actions}
    >
      <Widget.EmptyState title="No Upcoming Matches" />
    </Widget.Timer>
  );
}
