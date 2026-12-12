import { ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getStandings } from "../api";
import { OpenCommandAction, RefreshAction } from "./shared";

// A card holds at most twelve items.
const MAX_ROWS = 12;

const getTable = async () => (await getStandings()).table;

export default function LeagueTable() {
  const { club } = getPreferenceValues<Preferences.Widgets.LeagueTable>();
  const {
    data: table = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getTable, [], { keepPreviousData: true, onError: () => undefined });

  // Keep the favorite club on the card when it's below the rows that fit.
  let rows = table.slice(0, MAX_ROWS);
  const favorite = table.find((s) => s.club.id === club);
  if (favorite && !rows.includes(favorite)) rows = [...rows.slice(0, MAX_ROWS - 1), favorite];

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction title="Open Standings" icon={Icon.List} command="standings" />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {rows.map((standing) => (
        <Widget.List.Item
          key={standing.club.id}
          title={`${standing.rank}. ${standing.club.shortName}`}
          icon={{ value: standing.club.logo, tooltip: standing.zone?.label ?? standing.club.name }}
          accessories={[
            ...(standing === favorite ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }] : []),
            {
              text: { value: String(standing.points), color: Color.PrimaryText },
              tooltip: `Played ${standing.played} · ${standing.won}-${standing.drawn}-${standing.lost} · GD ${standing.goalDifference}`,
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
