import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { differenceInHours, format } from "date-fns";
import { formatScore, getKickoffDate, getMatchUrl, isLive } from "../utils";
import {
  getNextMatch,
  OpenCommandAction,
  RefreshAction,
  useMatchRefresh,
  widgetPromiseOptions,
} from "../utils/widget";

// Closer than this, the card counts down to kick-off; further away, it shows the date.
const COUNTDOWN_HOURS = 24;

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
        title="Open Fixtures & Results"
        icon={Icon.Calendar}
        command="result"
      />
      {match && (
        <Action.OpenInBrowser
          title="Open Live Ticker"
          url={getMatchUrl(match)}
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
  const kickoff = getKickoffDate(match);
  const { home, away } = match.teams;
  const fixture = `${home.nameShort} vs ${away.nameShort}`;
  const matchday = `Matchday ${match.matchday}`;

  if (isLive(match) || (kickoff && kickoff <= now)) {
    const status =
      match.matchStatus === "HALF"
        ? "Half-time"
        : match.minuteOfPlay?.minute
          ? `${match.minuteOfPlay.minute}'`
          : "Kick-off";

    return (
      <Widget.Status
        isLoading={isLoading}
        title={formatScore(match)}
        subtitle={`${status} · ${matchday}`}
        actions={actions}
      />
    );
  }

  // The kick-off time isn't set yet: show the days the matchday is played.
  if (!kickoff) {
    const start = new Date(match.matchdayRange.start);
    const end = new Date(match.matchdayRange.end);

    return (
      <Widget.Status
        isLoading={isLoading}
        title={fixture}
        subtitle={`${format(start, "EEE d")} – ${format(end, "EEE d MMM")} · ${matchday}`}
        actions={actions}
      />
    );
  }

  if (differenceInHours(kickoff, now) >= COUNTDOWN_HOURS) {
    return (
      <Widget.Status
        isLoading={isLoading}
        title={fixture}
        subtitle={`${format(kickoff, "EEE d MMM, HH:mm")} · ${matchday}`}
        actions={actions}
      />
    );
  }

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={fixture}
      subtitle={`${format(kickoff, "HH:mm")} · ${matchday}`}
      endsAt={kickoff}
      actions={actions}
    >
      <Widget.EmptyState title="No Upcoming Matches" />
    </Widget.Timer>
  );
}
