import {
  Color,
  getPreferenceValues,
  Icon,
  ActionPanel,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTable, LIGUE_1 } from "../api";
import { clubNumber, currentSeasonYear } from "../utils";
import {
  OpenCommandAction,
  RefreshAction,
  widgetPromiseOptions,
} from "../utils/widget";

// A card holds at most twelve items.
const MAX_ROWS = 12;

export default function LeagueTable() {
  const { club } = getPreferenceValues<Preferences.Widgets.LeagueTable>();

  const {
    data: table = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    getTable,
    [`${currentSeasonYear()}_${LIGUE_1}`],
    widgetPromiseOptions,
  );

  const entries = [...table].sort((a, b) => a.rank - b.rank);

  // Keep the favorite club on the card when it's below the rows that fit.
  let rows = entries.slice(0, MAX_ROWS);
  const favorite = entries.find((e) => clubNumber(e.clubId) === club);
  if (favorite && !rows.includes(favorite)) {
    rows = [...rows.slice(0, MAX_ROWS - 1), favorite];
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction
            title="Open Standings"
            icon={Icon.List}
            command="table"
          />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {rows.map((entry) => (
        <Widget.List.Item
          key={entry.clubId}
          title={`${entry.rank}. ${entry.clubIdentity.shortName}`}
          icon={entry.clubIdentity.assets.logo.small}
          accessories={[
            ...(entry === favorite
              ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }]
              : []),
            {
              text: { value: String(entry.points), color: Color.PrimaryText },
              tooltip: `Played ${entry.played} · GD ${entry.goalsDifference}`,
            },
          ]}
        />
      ))}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Standings" : "No Standings Yet"}
        subtitle={error?.message ?? "The season hasn't started."}
      />
    </Widget.List>
  );
}
