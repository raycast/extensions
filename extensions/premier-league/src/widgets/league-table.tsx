import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { expectedSeasonId, getStandings } from "../api";
import { Entry } from "../types";
import { getClubLogo } from "../utils";
import {
  OpenCommandAction,
  RefreshAction,
  widgetPromiseOptions,
} from "../utils/widget";

// A card holds at most twelve items.
const MAX_ROWS = 12;

const getTable = async (): Promise<Entry[]> => {
  const [table] = await getStandings(expectedSeasonId());

  return table?.entries ?? [];
};

export default function LeagueTable() {
  const { club } = getPreferenceValues<Preferences.Widgets.LeagueTable>();

  const {
    data: entries = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getTable, [], widgetPromiseOptions);

  // Keep the favourite club on the card when it's below the rows that fit.
  let rows = entries.slice(0, MAX_ROWS);
  const favourite = entries.find((e) => e.team.id === club);
  if (favourite && !rows.includes(favourite)) {
    rows = [...rows.slice(0, MAX_ROWS - 1), favourite];
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction
            title="Open Tables"
            icon={Icon.List}
            command="table"
          />
          <Action.OpenInBrowser
            title="Open on Premier League"
            url="https://www.premierleague.com/en/tables"
          />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {rows.map(({ team, overall }) => (
        <Widget.List.Item
          key={team.id}
          title={`${overall.position}. ${team.shortName}`}
          icon={{ source: getClubLogo(team.id), fallback: "default.png" }}
          accessories={[
            ...(team.id === club
              ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }]
              : []),
            {
              text: { value: String(overall.points), color: Color.PrimaryText },
              tooltip: `Played ${overall.played} · GD ${overall.goalsFor - overall.goalsAgainst}`,
            },
          ]}
        />
      ))}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Table" : "No Table Yet"}
        subtitle={error?.message ?? "The season hasn't started."}
      />
    </Widget.List>
  );
}
