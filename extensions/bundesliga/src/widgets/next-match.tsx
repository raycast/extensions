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
  getLiveStatus,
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

  // No match yet, or none to show: stay on the Status template the card mostly uses, carrying the message.
  if (!match) {
    const [title, subtitle] = isLoading
      ? ["Next Match", undefined]
      : error
        ? ["Couldn't Load Fixtures", error.message]
        : [
            "No Upcoming Matches",
            "The fixtures for next season aren't out yet.",
          ];

    return (
      <Widget.Status
        isLoading={isLoading}
        title={title}
        subtitle={subtitle}
        actions={actions}
      />
    );
  }

  const now = new Date();
  const kickoff = getKickoffDate(match);
  const { home, away } = match.teams;
  const fixture = `${home.nameShort} vs ${away.nameShort}`;
  const matchday = `Matchday ${match.matchday}`;

  if (
    kickoff &&
    !isLive(match) &&
    kickoff > now &&
    differenceInHours(kickoff, now) < COUNTDOWN_HOURS
  ) {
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

  let title = fixture;
  let when: string;
  if (isLive(match) || (kickoff && kickoff <= now)) {
    title = formatScore(match);
    when = getLiveStatus(match);
  } else if (kickoff) {
    when = format(kickoff, "EEE d MMM, HH:mm");
  } else {
    // The kick-off time isn't set yet: show the days the matchday is played.
    const start = new Date(match.matchdayRange.start);
    const end = new Date(match.matchdayRange.end);
    when = `${format(start, "EEE d")} – ${format(end, "EEE d MMM")}`;
  }

  return (
    <Widget.Status
      isLoading={isLoading}
      title={title}
      subtitle={`${when} · ${matchday}`}
      actions={actions}
    />
  );
}
