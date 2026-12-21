import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { openCommand, openGame } from "../lib/launch";
import { fetchScoreboard, Game } from "../api/espn";
import { LEAGUES, leagueByKey } from "../lib/leagues";
import { getFollowedTeams } from "../lib/storage";

async function loadScores(leagueKey: string) {
  const league = leagueByKey(leagueKey) ?? LEAGUES[0];
  const [games, followed] = await Promise.all([fetchScoreboard(league), getFollowedTeams()]);
  const mine = new Set(followed.filter((f) => f.leagueKey === league.key).map((f) => f.teamId));
  const isMine = (g: Game) => mine.has(g.home.team.id) || mine.has(g.away.team.id);
  const stateOrder = { in: 0, pre: 1, post: 2 } as const;
  const sorted = games.sort(
    (a, b) =>
      Number(isMine(b)) - Number(isMine(a)) ||
      stateOrder[a.state] - stateOrder[b.state] ||
      a.date.getTime() - b.date.getTime(),
  );
  // An array, not a Set: cached results are stored as JSON.
  return { league, games: sorted.slice(0, 12), followedIds: [...mine] };
}

function score(g: Game) {
  if (g.state === "pre") return `${g.away.team.abbreviation} @ ${g.home.team.abbreviation}`;
  return `${g.away.team.abbreviation} ${g.away.score ?? "-"} @ ${g.home.team.abbreviation} ${g.home.score ?? "-"}`;
}

export default function LeagueScoresWidget() {
  const { league: leagueKey = "football/nfl" } = getPreferenceValues<Preferences.Widgets.LeagueScores>();
  const { data, isLoading, error, revalidate } = useCachedPromise(loadScores, [leagueKey], {
    keepPreviousData: true,
  });
  const name = data?.league.name ?? leagueByKey(leagueKey)?.name ?? "League";

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Open Scoreboard" icon={Icon.List} onAction={openCommand("scoreboard", "hud")} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error && !data ? (
        <Widget.EmptyState title={`Couldn't load ${name} scores`} subtitle="Check your connection, then use Refresh." />
      ) : (
        <Widget.EmptyState title={`No ${name} games today`} subtitle="Change the league in Widget Settings." />
      )}
      {(data?.games ?? []).map((g) => {
        const ids = data?.followedIds ?? [];
        const followed = ids.includes(g.home.team.id) || ids.includes(g.away.team.id);
        return (
          <Widget.List.Item
            key={g.id}
            id={g.id}
            icon={g.away.team.logo ? { source: g.away.team.logo, fallback: Icon.Trophy } : Icon.Trophy}
            title={score(g)}
            subtitle={g.state === "in" ? { value: g.detail, color: Color.Red } : g.detail}
            accessories={
              followed ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Followed team" }] : []
            }
            actions={
              <ActionPanel>
                <Action
                  title="Show Box Score"
                  icon={Icon.BarChart}
                  onAction={openGame(data?.league.key ?? leagueKey, g.id)}
                />
                {g.url && <Action.OpenInBrowser title="Open Game on ESPN" url={g.url} />}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
