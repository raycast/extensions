import { Action, ActionPanel, getPreferenceValues, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { getCurrentSeason, getPrevNextMatches, getStandings } from "../api";
import { Match, Standing } from "../types";
import { getClubUrl, getMatchResult } from "../utils";
import { ANY_CLUB, formatScore, OpenCommandAction, RefreshAction, widgetPromiseOptions } from "../utils/widget";

const ordinal = (n: number) => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");

  return `${n}${suffix}`;
};

interface ClubSeason {
  standing: Standing;
  previous: Match[];
  next?: Match;
}

// The club's standing, with its last five results and its next match.
const getClubSeason = async (club: string): Promise<ClubSeason | null> => {
  const season = getCurrentSeason();
  const [standings, previousNext] = await Promise.all([getStandings(season), getPrevNextMatches(club, season)]);

  const standing = standings.find((s) => s.team.slug === club);
  if (!standing) return null;

  return {
    standing,
    previous: previousNext?.previous_matches ?? [],
    next: previousNext?.next_matches.find((m) => m.date),
  };
};

const ClubStats = ({ season }: { season: ClubSeason }) => {
  const { standing, next } = season;
  const { team } = standing;
  // Latest result last, as the Standings command shows it.
  const form = [...season.previous].reverse();
  const possible = standing.played * 3;
  const isHome = next?.home_team.slug === team.slug;

  return (
    <>
      <Widget.Stats.Item
        // Stats cards have no title of their own, so the club's name labels its position.
        title={team.nickname}
        value={ordinal(standing.position)}
        tooltip={`${team.name}: ${ordinal(standing.position)} in LaLiga EA Sports`}
      />
      <Widget.Stats.Item
        title="Points"
        value={String(standing.points)}
        fraction={possible ? standing.points / possible : undefined}
        tooltip={`${standing.points} of ${possible} possible, from ${standing.played} played`}
      />
      {next?.date && (
        <Widget.Stats.Item
          title={`Next · ${isHome ? "H" : "A"} · ${format(new Date(next.date), "EEE d MMM, HH:mm")}`}
          value={(isHome ? next.away_team : next.home_team).nickname}
          tooltip={next.venue.name}
        />
      )}
      {form.length > 0 && (
        <Widget.Stats.Item
          title="Form"
          value={form.map((m) => getMatchResult(m, team.slug)).join("")}
          tooltip={form.map((m) => formatScore(m)).join(", ")}
        />
      )}
    </>
  );
};

export default function MyClub() {
  const { club } = getPreferenceValues<Preferences.Widgets.MyClub>();
  const hasClub = club !== ANY_CLUB;

  const {
    data: season,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getClubSeason, [club], { ...widgetPromiseOptions, execute: hasClub });

  const emptyState = !hasClub
    ? { title: "Choose Your Club", subtitle: "Set Favorite Club in the extension's settings." }
    : error
      ? { title: "Couldn't Load Your Club", subtitle: error.message }
      : {
          title: "Club Not in the Standings",
          subtitle: "Your favorite club isn't in this season's LaLiga EA Sports.",
        };

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        hasClub ? (
          <ActionPanel>
            <OpenCommandAction title="Open Standings" icon={Icon.List} command="standing" />
            {season && <Action.OpenInBrowser title="Open Club Page" url={getClubUrl(season.standing.team.slug)} />}
            <RefreshAction onRefresh={revalidate} />
          </ActionPanel>
        ) : (
          <ActionPanel>
            <Action title="Choose Club" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        )
      }
    >
      {season && <ClubStats season={season} />}
      <Widget.EmptyState {...emptyState} />
    </Widget.Stats>
  );
}
