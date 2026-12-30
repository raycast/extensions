import { ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getCurrentSeasonMatches, getStandings } from "../api";
import { getPointsProgress } from "../lib/match";
import { OpenCommandAction, RefreshAction } from "./shared";

// The clubs at the top of the table the card follows.
const CONTENDERS = 4;
// Ring colors for clubs ESPN has no color for, in table order.
const FALLBACK_COLORS = [Color.Red, Color.Blue, Color.Green, Color.Purple];

const getTitleRace = async () => {
  const [{ table }, matches] = await Promise.all([getStandings(), getCurrentSeasonMatches()]);
  const progress = getPointsProgress(matches);
  const leader = table[0]?.points ?? 0;

  return table.slice(0, CONTENDERS).map((standing) => ({
    standing,
    gap: leader - standing.points,
    // Start from nothing so each line climbs from the same floor.
    points: [0, ...(progress.get(standing.club.id) ?? []).map((p) => p.points)],
  }));
};

export default function TitleRace() {
  const {
    data: race = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getTitleRace, [], { keepPreviousData: true, onError: () => undefined });

  // One scale for every chart, so the lines compare.
  const max = Math.max(...race.flatMap((r) => r.points), 3);

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction title="Open Standings" icon={Icon.List} command="standings" />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {race.map(({ standing, gap, points }, index) => (
        <Widget.Charts.Item
          key={standing.club.id}
          title={`${standing.rank}. ${standing.club.shortName}`}
          color={standing.club.color ? `#${standing.club.color}` : FALLBACK_COLORS[index]}
          points={points}
          min={0}
          max={max}
          accessories={[
            { text: { value: `${standing.points} pts`, color: Color.PrimaryText } },
            ...(gap > 0 ? [{ text: `−${gap}`, tooltip: `${gap} points behind the leader` }] : []),
          ]}
        />
      ))}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Title Race" : "No Matches Played Yet"}
        subtitle={error?.message ?? "The race starts with the first round."}
      />
    </Widget.Charts>
  );
}
