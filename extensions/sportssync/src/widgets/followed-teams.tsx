import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { Game } from "../api/espn";
import { formatPoints } from "../api/fantasy";
import { openCommand, openFantasy, openGame } from "../lib/launch";
import { LeagueRow, loadLeagueRows, loadTeamRows, shortName, TeamRow } from "../lib/summary";

const MAX_ITEMS = 12;
const launch = (name: string) => openCommand(name, "hud");

/** "KC 21–17 DEN" while live or final, "KC vs DEN" / "KC @ DEN" before. */
function title(game: Game, teamId: string): string {
  const us = game.away.team.id === teamId ? game.away : game.home;
  const them = us === game.home ? game.away : game.home;
  if (game.state === "pre")
    return `${us.team.abbreviation} ${us.homeAway === "home" ? "vs" : "@"} ${them.team.abbreviation}`;
  return `${us.team.abbreviation} ${us.score ?? "-"}–${them.score ?? "-"} ${them.team.abbreviation}`;
}

// Soonest upcoming first; teams with nothing scheduled (or that failed to load) last.
function startTime(row: TeamRow): number {
  return row.detail?.nextGame?.date.getTime() ?? Number.MAX_SAFE_INTEGER;
}

async function load(showFantasy: boolean) {
  const [teams, leagues] = await Promise.all([loadTeamRows(), showFantasy ? loadLeagueRows(true) : []]);
  // Keep leagues with a matchup to show, and leagues that failed to load so the failure is visible.
  return { teams, leagues: leagues.filter((l) => (l.me && l.opp) || l.error) };
}

type Entry = { kind: "team"; row: TeamRow } | { kind: "fantasy"; row: LeagueRow };

function TeamTile({ row }: { row: TeamRow }) {
  const { team, detail, error } = row;
  const g = detail?.nextGame;
  const url = g?.url ?? detail?.team.url;
  const subtitle = error
    ? { value: "Couldn't load", color: Color.Orange }
    : !g
      ? "No game scheduled"
      : g.state === "in"
        ? { value: `LIVE · ${g.detail}`, color: Color.Red }
        : g.detail;
  return (
    <Widget.List.Item
      id={team.key}
      icon={team.logo ? { source: team.logo, fallback: Icon.Trophy } : Icon.Trophy}
      title={g ? title(g, team.teamId) : team.abbreviation}
      subtitle={subtitle}
      accessories={
        error
          ? [{ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: error }]
          : detail?.record
            ? [{ text: detail.record, tooltip: detail.standing }]
            : []
      }
      actions={
        <ActionPanel>
          {g ? (
            <Action title="Show Box Score" icon={Icon.BarChart} onAction={openGame(team.leagueKey, g.id)} />
          ) : (
            <Action title="Open My Teams" icon={Icon.Star} onAction={launch("my-teams")} />
          )}
          {url && <Action.OpenInBrowser title={g?.url ? "Open Game on ESPN" : "Open Team on ESPN"} url={url} />}
        </ActionPanel>
      }
    />
  );
}

function FantasyTile({ row }: { row: LeagueRow }) {
  const name = shortName(row.snap?.leagueName ?? row.league.name, 22);
  if (row.error) {
    return (
      <Widget.List.Item
        id={`fantasy:${row.league.key}`}
        icon={{ source: Icon.Warning, tintColor: Color.Orange }}
        title={name}
        subtitle={{ value: "Couldn't load", color: Color.Orange }}
        accessories={[{ text: "Fantasy", tooltip: row.error }]}
        actions={
          <ActionPanel>
            <Action title="Open Fantasy Leagues" icon={Icon.Trophy} onAction={launch("fantasy-leagues")} />
          </ActionPanel>
        }
      />
    );
  }
  const diff = row.diff ?? 0;
  return (
    <Widget.List.Item
      id={`fantasy:${row.league.key}`}
      icon={{
        source: Icon.CircleFilled,
        tintColor: diff > 0 ? Color.Green : diff < 0 ? Color.Red : Color.SecondaryText,
      }}
      title={`${formatPoints(row.me?.score)}–${formatPoints(row.opp?.score)}`}
      subtitle={name}
      accessories={[{ text: `vs ${shortName(row.opp?.team?.name, 16)}`, tooltip: row.opp?.team?.name }]}
      actions={
        <ActionPanel>
          <Action title="Show Player Scores" icon={Icon.Person} onAction={openFantasy(row.league.key, "matchup")} />
          {row.snap?.url && <Action.OpenInBrowser title="Open League" url={row.snap.url} />}
        </ActionPanel>
      }
    />
  );
}

export default function FollowedTeamsWidget() {
  const { showFantasy = true } = getPreferenceValues<Preferences.Widgets.FollowedTeams>();
  const { data, isLoading, error, revalidate } = useCachedPromise(load, [showFantasy], { keepPreviousData: true });

  const teams = [...(data?.teams ?? [])].sort((a, b) => startTime(a) - startTime(b));
  const live = teams.filter((t) => t.detail?.nextGame?.state === "in");
  const rest = teams.filter((t) => t.detail?.nextGame?.state !== "in");
  // Live games, then fantasy matchups, then everything else; a card holds at most 12 items.
  const entries: Entry[] = [
    ...live.map((row) => ({ kind: "team" as const, row })),
    ...(data?.leagues ?? []).map((row) => ({ kind: "fantasy" as const, row })),
    ...rest.map((row) => ({ kind: "team" as const, row })),
  ].slice(0, MAX_ITEMS);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="tiles"
      actions={
        <ActionPanel>
          <Action title="Open My Teams" icon={Icon.Star} onAction={launch("my-teams")} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action title="Find Teams" icon={Icon.MagnifyingGlass} onAction={launch("find-teams")} />
        </ActionPanel>
      }
    >
      {error && !data ? (
        <Widget.EmptyState title="Couldn't load your teams" subtitle="Check your connection, then use Refresh." />
      ) : (
        <Widget.EmptyState title="Nothing to show yet" subtitle="Run Find Teams or Add Fantasy League." />
      )}
      {entries.map((e) =>
        e.kind === "team" ? (
          <TeamTile key={e.row.team.key} row={e.row} />
        ) : (
          <FantasyTile key={e.row.league.key} row={e.row} />
        ),
      )}
    </Widget.List>
  );
}
