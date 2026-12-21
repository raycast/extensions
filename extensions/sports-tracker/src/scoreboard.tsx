import { Action, ActionPanel, Color, Icon, LaunchProps, List, Keyboard } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { fetchScoreboard, Game } from "./api/espn";
import { ErrorView } from "./components/ErrorView";
import { GameDetail } from "./components/GameDetail";
import { gameMarkdown, matchupTitle, stateTag, teamIcon } from "./components/game";
import { useFollowedTeams } from "./lib/hooks";
import { GameLaunchContext } from "./lib/launch";
import { LEAGUES, leagueByKey } from "./lib/leagues";

function shiftDays(d: Date, n: number) {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

/** Widgets and the menu bar launch this command with a game to show its box score right away. */
export default function Command({ launchContext }: LaunchProps<{ launchContext?: GameLaunchContext }>) {
  return launchContext?.eventId ? <GameDetail {...launchContext} isRoot /> : <Scoreboard />;
}

function Scoreboard() {
  const [leagueKey, setLeagueKey] = useCachedState("scoreboard-league", LEAGUES[0].key);
  const [dayOffset, setDayOffset] = useState(0);
  const league = leagueByKey(leagueKey) ?? LEAGUES[0];
  const date = dayOffset === 0 ? undefined : shiftDays(new Date(), dayOffset);

  const {
    data: games = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    // Keyed by date rather than by offset, or tomorrow's "previous day" would first show today's saved one.
    (key: string, day?: string) => fetchScoreboard(leagueByKey(key)!, day ? new Date(day) : undefined),
    [league.key, date?.toDateString()],
  );
  const { data: followed = [] } = useFollowedTeams();
  const followedIds = new Set(followed.filter((f) => f.leagueKey === league.key).map((f) => f.teamId));
  const isMine = (g: Game) => followedIds.has(g.home.team.id) || followedIds.has(g.away.team.id);

  // Followed teams float to the top of each section.
  const sorted = [...games].sort(
    (a, b) => Number(isMine(b)) - Number(isMine(a)) || a.date.getTime() - b.date.getTime(),
  );
  const sections: [string, Game[]][] = [
    ["Live", sorted.filter((g) => g.state === "in")],
    ["Upcoming", sorted.filter((g) => g.state === "pre")],
    ["Final", sorted.filter((g) => g.state === "post")],
  ];

  const dateLabel =
    dayOffset === 0
      ? "Current"
      : (date ?? new Date()).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  const dayActions = (
    <ActionPanel.Section title={`Date: ${dateLabel}`}>
      <Action
        title="Previous Day"
        icon={Icon.ArrowLeft}
        shortcut={{ modifiers: ["cmd"], key: "[" }}
        onAction={() => setDayOffset((o) => o - 1)}
      />
      <Action
        title="Next Day"
        icon={Icon.ArrowRight}
        shortcut={{ modifiers: ["cmd"], key: "]" }}
        onAction={() => setDayOffset((o) => o + 1)}
      />
      {dayOffset !== 0 && (
        <Action
          title="Back to Today"
          icon={Icon.Calendar}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => setDayOffset(0)}
        />
      )}
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={games.length > 0}
      searchBarPlaceholder="Filter by team"
      searchBarAccessory={
        <List.Dropdown tooltip="League" value={league.key} onChange={setLeagueKey}>
          {LEAGUES.map((l) => (
            <List.Dropdown.Item key={l.key} title={l.name} value={l.key} />
          ))}
        </List.Dropdown>
      }
    >
      {error && games.length === 0 ? (
        <ErrorView title={`Couldn't load ${league.name} scores`} error={error} onRetry={revalidate}>
          {dayActions}
        </ErrorView>
      ) : (
        <List.EmptyView
          icon={Icon.Calendar}
          title={`No ${league.name} games ${dayOffset === 0 ? "right now" : "on this day"}`}
          description="Use ⌘[ and ⌘] to move between days."
          actions={<ActionPanel>{dayActions}</ActionPanel>}
        />
      )}
      {sections.map(([title, list]) => (
        <List.Section
          key={title}
          title={title}
          subtitle={`${league.short} · ${dateLabel}${list.length ? ` · ${list.length}` : ""}`}
        >
          {list.map((g) => (
            <List.Item
              key={g.id}
              icon={teamIcon(g.away.team.logo)}
              title={matchupTitle(g)}
              keywords={[g.home.team.name, g.away.team.name, g.home.team.abbreviation, g.away.team.abbreviation]}
              accessories={[
                ...(isMine(g)
                  ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Followed team" }]
                  : []),
                stateTag(g),
              ]}
              detail={<List.Item.Detail markdown={gameMarkdown(g)} />}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Box Score"
                    icon={Icon.BarChart}
                    target={<GameDetail leagueKey={league.key} eventId={g.id} />}
                  />
                  {g.url && <Action.OpenInBrowser title="Open Game on ESPN" url={g.url} />}
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                  {dayActions}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
