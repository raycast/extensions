import { Action, ActionPanel, getPreferenceValues, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getCurrentSeasonMatches, getStandings } from "../api";
import { clubUrl } from "../lib/clubs";
import { ANY_CLUB, formatKickoff, getLastMatches, getNextMatch, resultFor } from "../lib/match";
import { OpenCommandAction, ordinal, RefreshAction } from "./shared";

const FORM_LENGTH = 5;

const getClubSeason = async (clubId: string) => {
  const [{ table }, matches] = await Promise.all([getStandings(), getCurrentSeasonMatches()]);
  const standing = table.find((s) => s.club.id === clubId);
  if (!standing) return null;

  return {
    standing,
    next: getNextMatch(matches, clubId),
    form: getLastMatches(matches, clubId, FORM_LENGTH).map((m) => ({ match: m, result: resultFor(m, clubId) })),
  };
};

export default function MyClub() {
  const { club } = getPreferenceValues<Preferences.Widgets.MyClub>();
  const hasClub = club !== ANY_CLUB;

  const { data, error, isLoading, revalidate } = useCachedPromise(getClubSeason, [club], {
    execute: hasClub,
    keepPreviousData: true,
    onError: () => undefined,
  });

  const emptyState = !hasClub
    ? { title: "Choose Your Club", subtitle: "Set Favorite Club in the extension's settings." }
    : error
      ? { title: "Couldn't Load Your Club", subtitle: error.message }
      : { title: "Club Not in the Table", subtitle: "Your favorite club isn't in this season's Süper Lig." };

  const actions = hasClub ? (
    <ActionPanel>
      <OpenCommandAction title="Open Fixtures" icon={Icon.Calendar} command="fixtures" clubId={club} />
      <OpenCommandAction title="Open Standings" icon={Icon.List} command="standings" />
      {data && hasClub && <Action.OpenInBrowser title="Open Club Page" url={clubUrl(data.standing.club)} />}
      <RefreshAction onRefresh={revalidate} />
    </ActionPanel>
  ) : (
    <ActionPanel>
      <Action title="Choose Club" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  const content =
    hasClub &&
    data &&
    (() => {
      const { standing, next, form } = data;
      const possible = standing.played * 3;
      const isHome = next?.home.club.id === standing.club.id;
      const opponent = next ? (isHome ? next.away.club : next.home.club) : undefined;

      return (
        <>
          <Widget.Stats.Item
            // Stats cards have no title of their own, so the club's name labels its position.
            title={standing.club.shortName}
            value={ordinal(standing.rank)}
            tooltip={`${standing.club.name}: ${ordinal(standing.rank)} in the Süper Lig${standing.zone ? ` · ${standing.zone.label}` : ""}`}
          />
          <Widget.Stats.Item
            title="Points"
            value={String(standing.points)}
            fraction={possible ? Math.min(1, standing.points / possible) : undefined}
            tooltip={`${standing.points} of ${possible} possible, from ${standing.played} played`}
          />
          {next && opponent && (
            <Widget.Stats.Item
              title={`Next · ${isHome ? "Home" : "Away"} · ${formatKickoff(next, "EEE d MMM, HH:mm")}`}
              value={opponent.shortName}
              tooltip={next.venue}
            />
          )}
          {form.length > 0 && (
            <Widget.Stats.Item
              title="Form"
              value={form.map((f) => f.result ?? "–").join("")}
              tooltip={form
                .map(
                  ({ match }) =>
                    `${match.home.club.abbreviation} ${match.home.score}–${match.away.score} ${match.away.club.abbreviation}`,
                )
                .join(", ")}
            />
          )}
        </>
      );
    })();

  return (
    <Widget.Stats isLoading={hasClub && isLoading} actions={actions}>
      {content}
      <Widget.EmptyState {...emptyState} />
    </Widget.Stats>
  );
}
