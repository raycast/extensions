import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { differenceInHours, format } from "date-fns";
import { getCurrentSeason, getPrevNextMatches, getUpcomingMatches, isFinished, isLive } from "../api";
import { Match } from "../types";
import { getMatchUrl } from "../utils";
import {
  ANY_CLUB,
  formatScore,
  getLiveStatus,
  isPlaying,
  OpenCommandAction,
  RefreshAction,
  useMatchRefresh,
  widgetPromiseOptions,
} from "../utils/widget";

// Closer than this, the card counts down to kick-off; further away, it shows the date.
const COUNTDOWN_HOURS = 24;

// A match with no date has been postponed and has no kick-off to show yet.
// A canceled match can keep its date: it isn't one to count down to.
const isUpcoming = (match: Match) => Boolean(match.date) && !isFinished(match) && match.status !== "Canceled";

const getNextMatch = async (club: string): Promise<Match | null> => {
  const season = getCurrentSeason();

  // For a club whose match of the gameweek is over, or that has none, its next match comes from this request: start it
  // alongside the gameweek's, and let its error count only when its answer is needed.
  const previousNext = club === ANY_CLUB ? undefined : getPrevNextMatches(club, season);
  previousNext?.catch(() => undefined);

  const matches = await getUpcomingMatches(season);
  const candidates = previousNext ? matches.filter((m) => isPlaying(m, club)) : matches;

  const match = candidates.find(isLive) ?? candidates.find(isUpcoming);
  if (match || !previousNext) return match ?? null;

  return (await previousNext)?.next_matches.find(isUpcoming) ?? null;
};

export default function NextMatch() {
  const { club } = getPreferenceValues<Preferences.Widgets.NextMatch>();

  const { data: match, error, isLoading, revalidate } = useCachedPromise(getNextMatch, [club], widgetPromiseOptions);

  useMatchRefresh(match ? [match] : [], revalidate);

  const actions = (
    <ActionPanel>
      <OpenCommandAction title="Open Fixtures & Results" icon={Icon.Calendar} command="result" />
      {match && <Action.OpenInBrowser title="Open Match Center" url={getMatchUrl(match)} />}
      <RefreshAction onRefresh={revalidate} />
    </ActionPanel>
  );

  // Keep the countdown card's layout when there is no fixture to time.
  if (!match?.date) {
    const empty = match
      ? { title: `${match.home_team.nickname} vs ${match.away_team.nickname}`, subtitle: "Kick-off to be confirmed" }
      : error
        ? { title: "Couldn't Load Fixtures", subtitle: error.message }
        : isLoading
          ? { title: "Next Match" }
          : { title: "No Upcoming Matches", subtitle: "The fixtures for next season aren't out yet." };

    return (
      <Widget.Timer title="Next Match" isLoading={isLoading} actions={actions}>
        <Widget.EmptyState {...empty} />
      </Widget.Timer>
    );
  }

  const now = new Date();
  const kickoff = new Date(match.date);
  const fixture = `${match.home_team.nickname} vs ${match.away_team.nickname}`;
  // Live, or too far off to count down to: a status line instead of a timer.
  const status =
    isLive(match) || kickoff <= now
      ? { title: formatScore(match), subtitle: `${getLiveStatus(match)} · ${match.venue.name}` }
      : differenceInHours(kickoff, now) >= COUNTDOWN_HOURS
        ? { title: fixture, subtitle: `${format(kickoff, "EEE d MMM, HH:mm")} · ${match.venue.name}` }
        : undefined;

  if (status) {
    return <Widget.Status isLoading={isLoading} actions={actions} {...status} />;
  }

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={fixture}
      subtitle={`${format(kickoff, "HH:mm")} · ${match.venue.name}`}
      endsAt={kickoff}
      actions={actions}
    >
      <Widget.EmptyState title="No Upcoming Matches" />
    </Widget.Timer>
  );
}
