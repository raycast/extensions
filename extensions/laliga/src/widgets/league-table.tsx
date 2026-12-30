import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getCurrentSeason, getStandings } from "../api";
import { OpenCommandAction, RefreshAction, widgetPromiseOptions } from "../utils/widget";

// A card holds at most twelve items.
const MAX_ROWS = 12;

export default function LeagueTable() {
  const { club } = getPreferenceValues<Preferences.Widgets.LeagueTable>();

  const {
    data: standings = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getStandings, [getCurrentSeason()], widgetPromiseOptions);

  // Keep the favorite club on the card when it's below the rows that fit.
  let rows = standings.slice(0, MAX_ROWS);
  const favorite = standings.find((s) => s.team.slug === club);
  if (favorite && !rows.includes(favorite)) {
    rows = [...rows.slice(0, MAX_ROWS - 1), favorite];
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction title="Open Standings" icon={Icon.List} command="standing" />
          <Action.OpenInBrowser title="Open on LaLiga" url="https://www.laliga.com/en-GB/laliga-easports/standing" />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {rows.map((standing) => (
        <Widget.List.Item
          key={standing.team.slug}
          title={`${standing.position}. ${standing.team.nickname}`}
          icon={standing.team.shield.url}
          accessories={[
            ...(standing.team.slug === club ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }] : []),
            {
              text: { value: String(standing.points), color: Color.PrimaryText },
              tooltip: `Played ${standing.played} · GD ${standing.goal_difference}`,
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
