import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTable } from "../api";
import { Entry } from "../types/firebase";
import { BUNDESLIGA } from "../utils";
import {
  OpenCommandAction,
  RefreshAction,
  widgetPromiseOptions,
} from "../utils/widget";

// A card holds at most twelve items.
const MAX_ROWS = 12;

const getBundesligaTable = (): Promise<Entry[]> => getTable(BUNDESLIGA);

export default function LeagueTable() {
  const { club } = getPreferenceValues<Preferences.Widgets.LeagueTable>();

  const {
    data: entries = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getBundesligaTable, [], widgetPromiseOptions);

  // Keep the favorite club on the card when it's below the rows that fit.
  let rows = entries.slice(0, MAX_ROWS);
  const favorite = entries.find((e) => e.club.id === club);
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
            title="Open Tables"
            icon={Icon.List}
            command="table"
          />
          <Action.OpenInBrowser
            title="Open on Bundesliga"
            url={`https://www.bundesliga.com/en/${BUNDESLIGA}/table`}
          />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {rows.map((entry) => (
        <Widget.List.Item
          key={entry.club.id}
          title={`${entry.rank}. ${entry.club.nameShort}`}
          icon={{ source: entry.club.logoUrl, fallback: "icon.png" }}
          accessories={[
            ...(entry.club.id === club
              ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }]
              : []),
            {
              text: { value: String(entry.points), color: Color.PrimaryText },
              tooltip: `Played ${entry.gamesPlayed} · GD ${entry.goalDifference}`,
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
