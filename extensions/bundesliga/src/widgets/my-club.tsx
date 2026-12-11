import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { getTable } from "../api";
import { Entry, Matchday } from "../types/firebase";
import { BUNDESLIGA, getClubUrl, getKickoffDate } from "../utils";
import {
  ANY_CLUB,
  getNextMatch,
  OpenCommandAction,
  RefreshAction,
  widgetPromiseOptions,
} from "../utils/widget";

const ordinal = (n: number) => {
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");

  return `${n}${suffix}`;
};

// The club's table entry and its next match. The table has no recent form, so the card shows the season's record.
const getClubSeason = async (club: string) => {
  const [entries, next] = await Promise.all([
    getTable(BUNDESLIGA),
    getNextMatch(club),
  ]);
  const entry = entries.find((e) => e.club.id === club);

  return entry ? { entry, next } : null;
};

const ClubStats = ({
  entry,
  next,
}: {
  entry: Entry;
  next: Matchday | null;
}) => {
  const { club } = entry;
  const possible = entry.gamesPlayed * 3;
  const isHome = next?.teams.home.dflDatalibraryClubId === club.id;
  const kickoff = next && getKickoffDate(next);

  return (
    <>
      <Widget.Stats.Item
        // Stats cards have no title of their own, so the club's name labels its position.
        title={club.nameShort}
        value={ordinal(entry.rank)}
        tooltip={`${club.nameFull}: ${ordinal(entry.rank)} in the Bundesliga`}
      />
      <Widget.Stats.Item
        title="Points"
        value={String(entry.points)}
        fraction={possible ? entry.points / possible : undefined}
        tooltip={`${entry.points} of ${possible} possible, from ${entry.gamesPlayed} played`}
      />
      {next && (
        <Widget.Stats.Item
          title={`Next · ${isHome ? "H" : "A"} · ${kickoff ? format(kickoff, "EEE d MMM, HH:mm") : `Matchday ${next.matchday}`}`}
          value={(isHome ? next.teams.away : next.teams.home).nameShort}
        />
      )}
      <Widget.Stats.Item
        title="W–D–L"
        value={`${entry.wins}–${entry.draws}–${entry.losses}`}
        tooltip={`${entry.goalsScored} scored, ${entry.goalsAgainst} conceded`}
      />
    </>
  );
};

export default function MyClub() {
  const { club } = getPreferenceValues<Preferences.Widgets.MyClub>();
  const hasClub = club !== ANY_CLUB;

  const { data, error, isLoading, revalidate } = useCachedPromise(
    getClubSeason,
    [club],
    { ...widgetPromiseOptions, execute: hasClub },
  );

  let emptyState = {
    title: "Club Not in the Table",
    subtitle: "Your favorite club isn't in this season's Bundesliga.",
  };
  if (!hasClub) {
    emptyState = {
      title: "Choose Your Club",
      subtitle: "Set Favorite Club in the extension's settings.",
    };
  } else if (error) {
    emptyState = { title: "Couldn't Load Your Club", subtitle: error.message };
  }

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        hasClub ? (
          <ActionPanel>
            <OpenCommandAction
              title="Open Tables"
              icon={Icon.List}
              command="table"
            />
            {data && (
              <Action.OpenInBrowser
                title="Open Club Page"
                url={getClubUrl(data.entry.club.slugifiedFull)}
              />
            )}
            <RefreshAction onRefresh={revalidate} />
          </ActionPanel>
        ) : (
          <ActionPanel>
            <Action
              title="Choose Club"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        )
      }
    >
      {data && <ClubStats entry={data.entry} next={data.next} />}
      <Widget.EmptyState {...emptyState} />
    </Widget.Stats>
  );
}
