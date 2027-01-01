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
import { getTable, LIGUE_1 } from "../api";
import { Match, Standing } from "../types";
import { clubNumber, currentSeasonYear } from "../utils";
import {
  ANY_CLUB,
  getKickoffDate,
  getNextMatch,
  OpenCommandAction,
  RefreshAction,
  widgetPromiseOptions,
} from "../utils/widget";

const FORM_LENGTH = 5;

const ordinal = (n: number) => {
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");

  return `${n}${suffix}`;
};

// The club's standing, which carries its results, and its next match.
const getClubSeason = async (club: string) => {
  const [table, next] = await Promise.all([
    getTable(`${currentSeasonYear()}_${LIGUE_1}`),
    getNextMatch(club),
  ]);
  const standing = table.find((s) => clubNumber(s.clubId) === club);

  return standing ? { standing, next } : null;
};

const ClubStats = ({
  standing,
  next,
}: {
  standing: Standing;
  next: Match | null;
}) => {
  const { clubIdentity: club } = standing;
  const possible = standing.played * 3;
  const form = standing.seasonResults.slice(-FORM_LENGTH);
  const isHome = next?.home.clubId === standing.clubId;
  const opponent = next ? (isHome ? next.away : next.home) : undefined;
  const kickoff = next ? getKickoffDate(next) : undefined;

  return (
    <>
      <Widget.Stats.Item
        // Stats cards have no title of their own, so the club's name labels its position.
        title={club.shortName}
        value={ordinal(standing.rank)}
        tooltip={`${club.name}: ${ordinal(standing.rank)} in Ligue 1`}
      />
      <Widget.Stats.Item
        title="Points"
        value={String(standing.points)}
        fraction={possible ? standing.points / possible : undefined}
        tooltip={`${standing.points} of ${possible} possible, from ${standing.played} played`}
      />
      {next && opponent && (
        <Widget.Stats.Item
          title={`Next · ${isHome ? "H" : "A"} · ${kickoff ? format(kickoff, "EEE d MMM, HH:mm") : "TBC"}`}
          value={opponent.clubIdentity.shortName}
          tooltip={`Game Week ${next.gameWeekNumber}`}
        />
      )}
      {form.length > 0 && (
        <Widget.Stats.Item
          title="Form"
          value={form.map((r) => r.resultLetter.toUpperCase()).join("")}
          tooltip={form
            .map(
              (r) =>
                `${r.side === "home" ? "H" : "A"} ${r.score.home}–${r.score.away}`,
            )
            .join(", ")}
        />
      )}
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

  const emptyState = !hasClub
    ? {
        title: "Choose Your Club",
        subtitle: "Set Favorite Club in the extension's settings.",
      }
    : error
      ? { title: "Couldn't Load Your Club", subtitle: error.message }
      : {
          title: "Club Not in the Table",
          subtitle: "Your favorite club isn't in this season's Ligue 1.",
        };

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        hasClub ? (
          <ActionPanel>
            <OpenCommandAction
              title="Open Standings"
              icon={Icon.List}
              command="table"
            />
            <OpenCommandAction
              title="Open Clubs"
              icon={Icon.TwoPeople}
              command="club"
            />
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
      {data && <ClubStats standing={data.standing} next={data.next} />}
      <Widget.EmptyState {...emptyState} />
    </Widget.Stats>
  );
}
