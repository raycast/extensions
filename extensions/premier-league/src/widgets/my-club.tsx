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
import { expectedSeasonId, getTables } from "../api";
import { Entry } from "../types";
import {
  formatScore,
  getClubUrl,
  getKickoffDate,
  getMatchResult,
} from "../utils";
import {
  ANY_CLUB,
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

// The club's table entry, with its form and next match.
const getClubEntry = async (club: string): Promise<Entry | null> => {
  const [table] = await getTables(expectedSeasonId());

  return table?.entries.find((e) => e.team.id === club) ?? null;
};

const ClubStats = ({ entry }: { entry: Entry }) => {
  const { team, overall, next } = entry;
  const form = [...(entry.form ?? [])].reverse();
  const possible = overall.played * 3;
  const isHome = next?.homeTeam.id === team.id;

  return (
    <>
      <Widget.Stats.Item
        // Stats cards have no title of their own, so the club's name labels its position.
        title={team.shortName}
        value={ordinal(overall.position)}
        tooltip={`${team.name}: ${ordinal(overall.position)} in the Premier League`}
      />
      <Widget.Stats.Item
        title="Points"
        value={String(overall.points)}
        fraction={possible ? overall.points / possible : undefined}
        tooltip={`${overall.points} of ${possible} possible, from ${overall.played} played`}
      />
      {next && (
        <Widget.Stats.Item
          title={`Next · ${isHome ? "H" : "A"} · ${format(getKickoffDate(next.kickoff, next.kickoffTimezone), "EEE d MMM, HH:mm")}`}
          value={(isHome ? next.awayTeam : next.homeTeam).shortName}
          tooltip={next.ground}
        />
      )}
      {form.length > 0 && (
        <Widget.Stats.Item
          title="Form"
          value={form.map((m) => getMatchResult(m, team.id)).join("")}
          tooltip={form.map(formatScore).join(", ")}
        />
      )}
    </>
  );
};

export default function MyClub() {
  const { club } = getPreferenceValues<Preferences.Widgets.MyClub>();
  const hasClub = club !== ANY_CLUB;

  const {
    data: entry,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getClubEntry, [club], {
    ...widgetPromiseOptions,
    execute: hasClub,
  });

  let emptyState = {
    title: "Club Not in the Table",
    subtitle: "Your favourite club isn't in this season's Premier League.",
  };
  if (!hasClub) {
    emptyState = {
      title: "Choose Your Club",
      subtitle: "Set Favourite Club in the extension's settings.",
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
            {entry && (
              <Action.OpenInBrowser
                title="Open Club Page"
                url={getClubUrl(entry.team.id, entry.team.name)}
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
      {entry && <ClubStats entry={entry} />}
      <Widget.EmptyState {...emptyState} />
    </Widget.Stats>
  );
}
