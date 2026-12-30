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
import { getCurrentSeasonId, getStandings } from "../api";
import { Match, Standing } from "../types";
import { teamUrl } from "../utils";
import {
  ANY_CLUB,
  clubKey,
  getKickoffDate,
  getNextMatch,
  OpenCommandAction,
  RefreshAction,
  statForm,
  statNumber,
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

// The club's standing, which carries its form, and its next match.
const getClubSeason = async (club: string) => {
  const [table, next] = await Promise.all([
    getCurrentSeasonId().then(getStandings),
    getNextMatch(club),
  ]);
  const standing = table.find((s) => clubKey(s.teamId) === club);

  return standing ? { standing, next } : null;
};

const ClubStats = ({
  standing,
  next,
}: {
  standing: Standing;
  next: Match | null;
}) => {
  const rank = statNumber(standing, "rank");
  const points = statNumber(standing, "points");
  const played = statNumber(standing, "matches-played");
  const possible = played * 3;
  // Oldest first: the last five results, newest on the right.
  const form = statForm(standing).slice(-FORM_LENGTH);
  const isHome = next?.home.teamId === standing.teamId;
  const opponent = next ? (isHome ? next.away : next.home) : undefined;
  const kickoff = next ? getKickoffDate(next) : undefined;

  return (
    <>
      <Widget.Stats.Item
        // Stats cards have no title of their own, so the club's name labels its position.
        title={standing.shortName}
        value={ordinal(rank)}
        tooltip={`${standing.officialName}: ${ordinal(rank)} in Serie A`}
      />
      <Widget.Stats.Item
        title="Points"
        value={String(points)}
        fraction={possible ? points / possible : undefined}
        tooltip={`${points} of ${possible} possible, from ${played} played`}
      />
      {next && opponent && (
        <Widget.Stats.Item
          title={`Next · ${isHome ? "H" : "A"} · ${kickoff ? format(kickoff, "EEE d MMM, HH:mm") : "TBC"}`}
          value={opponent.shortName}
          tooltip={`${next.matchSet.name} · ${next.stadiumName}`}
        />
      )}
      {form.length > 0 && (
        <Widget.Stats.Item
          title="Form"
          value={form.map((f) => f.formLabelAbbreviation).join("")}
          tooltip={form.map((f) => f.formLabel).join(", ")}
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
          subtitle: "Your favorite club isn't in this season's Serie A.",
        };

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
                url={teamUrl(data.standing)}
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
      {data && <ClubStats standing={data.standing} next={data.next} />}
      <Widget.EmptyState {...emptyState} />
    </Widget.Stats>
  );
}
