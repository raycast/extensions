import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { differenceInHours, format } from "date-fns";
import { matchUrl } from "../utils";
import {
  formatScore,
  getKickoffDate,
  getLiveStatus,
  getNextMatch,
  isLive,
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
        <Action.OpenInBrowser title="Open Match Page" url={matchUrl(match)} />
      )}
      <RefreshAction onRefresh={revalidate} />
    </ActionPanel>
  );

  const now = new Date();
  const kickoff = match ? getKickoffDate(match) : undefined;

  // Count down only when kick-off is close; every other state stays on the Status card.
  if (
    match &&
    kickoff &&
    !isLive(match) &&
    kickoff > now &&
    differenceInHours(kickoff, now) < COUNTDOWN_HOURS
  ) {
    return (
      <Widget.Timer
        isLoading={isLoading}
        title={`${match.home.shortName} vs ${match.away.shortName}`}
        subtitle={`${format(kickoff, "HH:mm")} · ${match.stadiumName}`}
        endsAt={kickoff}
        actions={actions}
      >
        <Widget.EmptyState title="No Upcoming Matches" />
      </Widget.Timer>
    );
  }

  let status: { title: string; subtitle?: string };
  if (!match) {
    status = isLoading
      ? { title: "Next Match" }
      : error
        ? { title: "Couldn't Load Fixtures", subtitle: error.message }
        : {
            title: "No Upcoming Matches",
            subtitle: "The fixtures for next season aren't out yet.",
          };
  } else {
    const fixture = `${match.home.shortName} vs ${match.away.shortName}`;
    const matchday = match.matchSet.name;

    if (isLive(match) || (kickoff && kickoff <= now)) {
      status = {
        title: formatScore(match),
        subtitle: `${getLiveStatus(match)} · ${match.stadiumName}`,
      };
    } else if (kickoff) {
      status = {
        title: fixture,
        subtitle: `${format(kickoff, "EEE d MMM, HH:mm")} · ${match.stadiumName}`,
      };
    } else {
      status = {
        title: fixture,
        subtitle: `Kick-off to be confirmed · ${matchday}`,
      };
    }
  }

  return <Widget.Status isLoading={isLoading} actions={actions} {...status} />;
}
