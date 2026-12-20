import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { Game } from "../api/espn";
import { formatPoints } from "../api/fantasy";
import { LeagueRow, loadLeagueRows, loadTeamRows, shortName, TeamRow } from "../lib/summary";

const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

/** "KC 21–17 DEN" while live or final, "KC vs DEN" / "KC @ DEN" before. */
function title(game: Game, teamId: string): string {
  const us = game.away.team.id === teamId ? game.away : game.home;
  const them = us === game.home ? game.away : game.home;
  if (game.state === "pre")
    return `${us.team.abbreviation} ${us.homeAway === "home" ? "vs" : "@"} ${them.team.abbreviation}`;
  return `${us.team.abbreviation} ${us.score ?? "-"}–${them.score ?? "-"} ${them.team.abbreviation}`;
}

// Live games first, then soonest upcoming, then teams with nothing scheduled.
function rank(row: TeamRow): number {
  const g = row.detail?.nextGame;
  if (!g) return Number.MAX_SAFE_INTEGER;
  if (g.state === "in") return 0;
  return g.date.getTime();
}

async function load(showFantasy: boolean) {
  const [teams, leagues] = await Promise.all([loadTeamRows(), showFantasy ? loadLeagueRows(true) : []]);
  return { teams, leagues: leagues.filter((l) => l.me && l.opp) };
}

function FantasyTile({ row }: { row: LeagueRow }) {
  const diff = row.diff ?? 0;
  return (
    <Widget.List.Item
      id={`fantasy:${row.league.key}`}
      icon={{
        source: Icon.CircleFilled,
        tintColor: diff > 0 ? Color.Green : diff < 0 ? Color.Red : Color.SecondaryText,
      }}
      title={`${formatPoints(row.me?.score)}–${formatPoints(row.opp?.score)}`}
      subtitle={shortName(row.snap?.leagueName ?? row.league.name, 22)}
      accessories={[{ text: `vs ${shortName(row.opp?.team?.name, 16)}`, tooltip: row.opp?.team?.name }]}
      actions={
        <ActionPanel>
          {row.snap?.url ? (
            <Action.OpenInBrowser title="Open League" url={row.snap.url} />
          ) : (
            <Action title="Open Fantasy Leagues" icon={Icon.Trophy} onAction={launch("fantasy-leagues")} />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function FollowedTeamsWidget() {
  const { showFantasy = true } = getPreferenceValues<Preferences.Widgets.FollowedTeams>();
  const { data, isLoading } = useCachedPromise(load, [showFantasy], { keepPreviousData: true });
  const teams = [...(data?.teams ?? [])].sort((a, b) => rank(a) - rank(b));
  const leagues = data?.leagues ?? [];
  // Order: live games, then fantasy matchups, then upcoming games. A card holds at most 12 items.
  const live = teams.filter((t) => t.detail?.nextGame?.state === "in");
  const rest = teams.filter((t) => t.detail?.nextGame?.state !== "in");
  const fantasyCount = Math.min(leagues.length, 12 - live.length);
  const rows = [...live, ...rest].slice(0, 12 - fantasyCount);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="tiles"
      actions={
        <ActionPanel>
          <Action title="Open My Teams" icon={Icon.Star} onAction={launch("my-teams")} />
          <Action title="Find Teams" icon={Icon.MagnifyingGlass} onAction={launch("find-teams")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Nothing to show yet" subtitle="Run Find Teams or Add Fantasy League." />
      {[
        ...live.map((t) => ({ kind: "team" as const, t })),
        ...leagues.slice(0, fantasyCount).map((l) => ({ kind: "fantasy" as const, l })),
        ...rows.slice(live.length).map((t) => ({ kind: "team" as const, t })),
      ].map((entry) => {
        if (entry.kind === "fantasy") return <FantasyTile key={entry.l.league.key} row={entry.l} />;
        const { team, detail } = entry.t;
        const g = detail?.nextGame;
        const url = g?.url ?? detail?.team.url;
        const icon = team.logo ? { source: team.logo, fallback: Icon.Trophy } : Icon.Trophy;
        const subtitle = !g
          ? "No game scheduled"
          : g.state === "in"
            ? { value: `LIVE · ${g.detail}`, color: Color.Red }
            : g.detail;
        return (
          <Widget.List.Item
            key={team.key}
            id={team.key}
            icon={icon}
            title={g ? title(g, team.teamId) : team.abbreviation}
            subtitle={subtitle}
            accessories={detail?.record ? [{ text: detail.record, tooltip: detail.standing }] : []}
            actions={
              <ActionPanel>
                {url ? (
                  <Action.OpenInBrowser title={g?.url ? "Open Game on ESPN" : "Open Team on ESPN"} url={url} />
                ) : (
                  <Action title="Open My Teams" icon={Icon.Star} onAction={launch("my-teams")} />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
