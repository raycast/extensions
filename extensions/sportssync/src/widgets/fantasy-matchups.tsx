import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { openCommand, openFantasy } from "../lib/launch";
import { formatPoints } from "../api/fantasy";
import { LeagueRow, loadLeagueRows, shortName } from "../lib/summary";

const launch = (name: string) => openCommand(name, "hud");

function scoreColor(diff?: number) {
  if (diff === undefined || diff === 0) return Color.SecondaryText;
  return diff > 0 ? Color.Green : Color.Red;
}

function itemProps(row: LeagueRow) {
  const leagueName = row.snap?.leagueName ?? row.league.name;
  if (row.me && row.opp) {
    return {
      // Raycast shrinks the title along with a long subtitle, so the league name goes in the icon tooltip to keep the score readable.
      title: `${formatPoints(row.me.score)}–${formatPoints(row.opp.score)}`,
      subtitle: `vs ${shortName(row.opp.team?.name, 16)}`,
      icon: { value: { source: Icon.CircleFilled, tintColor: scoreColor(row.diff) }, tooltip: leagueName },
    };
  }
  return {
    title: leagueName,
    subtitle: row.error
      ? { value: "Couldn't load", color: Color.Orange }
      : row.league.myTeamId
        ? "No matchup this week"
        : "Set your team in Fantasy Leagues",
    icon: Icon.Trophy,
  };
}

export default function FantasyMatchupsWidget() {
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadLeagueRows, [true], { keepPreviousData: true });
  // Leagues with a live matchup first.
  const rows = [...data].sort((a, b) => Number(!!b.me && !!b.opp) - Number(!!a.me && !!a.opp)).slice(0, 12);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Open Fantasy Leagues" icon={Icon.Trophy} onAction={launch("fantasy-leagues")} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action title="Add Fantasy League" icon={Icon.Plus} onAction={launch("add-fantasy-league")} />
        </ActionPanel>
      }
    >
      {error && data.length === 0 ? (
        <Widget.EmptyState title="Couldn't load your leagues" subtitle="Check your connection, then use Refresh." />
      ) : (
        <Widget.EmptyState
          title="No fantasy leagues in season"
          subtitle="Leagues show up here from their draft until their season ends."
        />
      )}
      {rows.map((row) => {
        const props = itemProps(row);
        return (
          <Widget.List.Item
            key={row.league.key}
            id={row.league.key}
            {...props}
            accessories={
              row.error ? [{ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: row.error }] : []
            }
            actions={
              <ActionPanel>
                {row.me && row.opp ? (
                  <Action
                    title="Show Player Scores"
                    icon={Icon.Person}
                    onAction={openFantasy(row.league.key, "matchup")}
                  />
                ) : (
                  <Action title="Show League" icon={Icon.List} onAction={openFantasy(row.league.key, "league")} />
                )}
                {row.snap?.url && <Action.OpenInBrowser title="Open League" url={row.snap.url} />}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
