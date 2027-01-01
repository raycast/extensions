import {
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getCurrentSeasonId, getStandings } from "../api";
import { mediaUrl } from "../utils";
import {
  clubKey,
  OpenCommandAction,
  RefreshAction,
  statNumber,
  widgetPromiseOptions,
} from "../utils/widget";

// A card holds at most twelve items.
const MAX_ROWS = 12;

const getTable = async () => getStandings(await getCurrentSeasonId());

export default function LeagueTable() {
  const { club } = getPreferenceValues<Preferences.Widgets.LeagueTable>();

  const {
    data: table = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getTable, [], widgetPromiseOptions);

  const entries = [...table].sort(
    (a, b) => statNumber(a, "rank") - statNumber(b, "rank"),
  );

  // Keep the favorite club on the card when it's below the rows that fit.
  let rows = entries.slice(0, MAX_ROWS);
  const favorite = entries.find((e) => clubKey(e.teamId) === club);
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
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {rows.map((entry) => (
        <Widget.List.Item
          key={entry.teamId}
          title={`${statNumber(entry, "rank")}. ${entry.shortName}`}
          icon={mediaUrl(entry.imagery.teamLogo)}
          accessories={[
            ...(entry === favorite
              ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }]
              : []),
            {
              text: {
                value: String(statNumber(entry, "points")),
                color: Color.PrimaryText,
              },
              tooltip: `Played ${statNumber(entry, "matches-played")} · GD ${statNumber(entry, "goal-difference")}`,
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
