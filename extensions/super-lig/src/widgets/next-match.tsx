import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { differenceInHours, format } from "date-fns";
import { useSeasonMatches } from "../lib/data";
import { formatFixture, formatKickoff, formatScore, getNextMatch, isLive } from "../lib/match";
import { useMatchRefresh } from "../lib/refresh";
import { OpenCommandAction, RefreshAction } from "./shared";

// Closer than this, the card counts down to kick-off; further away, it shows the date.
const COUNTDOWN_HOURS = 24;

export default function NextMatch() {
  const { club } = getPreferenceValues<Preferences.Widgets.NextMatch>();
  const { data: matches, error, isLoading, revalidate } = useSeasonMatches({ keepToast: false });

  const match = matches ? getNextMatch(matches, club) : undefined;
  useMatchRefresh(match ? [match] : [], revalidate);

  const actions = (
    <ActionPanel>
      <OpenCommandAction title="Open Fixtures" icon={Icon.Calendar} command="fixtures" clubId={club} />
      {match && <Action.OpenInBrowser title="Open Match Page" url={match.url} />}
      <RefreshAction onRefresh={revalidate} />
    </ActionPanel>
  );

  const now = new Date();
  const venue = match?.venue ? ` · ${match.venue}` : "";

  if (
    match &&
    match.hasKickoffTime &&
    !isLive(match) &&
    match.kickoff > now &&
    differenceInHours(match.kickoff, now) < COUNTDOWN_HOURS
  ) {
    return (
      <Widget.Timer
        isLoading={isLoading}
        title={formatFixture(match)}
        subtitle={`Kick-off ${format(match.kickoff, "HH:mm")}${venue}`}
        endsAt={match.kickoff}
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
        : { title: "No Upcoming Matches", subtitle: "Next season's fixtures aren't out yet." };
  } else if (isLive(match) || (match.hasKickoffTime && match.kickoff <= now)) {
    status = { title: formatScore(match), subtitle: `${isLive(match) ? match.clock : "Kicking off"}${venue}` };
  } else {
    status = { title: formatFixture(match), subtitle: `${formatKickoff(match)}${venue}` };
  }

  return <Widget.Status isLoading={isLoading} actions={actions} {...status} />;
}
