import {
  Color,
  getPreferenceValues,
  Icon,
  Image,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { Game, gameLine } from "./api/espn";
import { LeagueRow, loadLeagueRows, loadTeamRows, TeamRow } from "./lib/summary";

async function loadMenu(showFantasy: boolean): Promise<{ teams: TeamRow[]; leagues: LeagueRow[] }> {
  const [teams, leagues] = await Promise.all([loadTeamRows(), showFantasy ? loadLeagueRows(true) : []]);
  return { teams, leagues };
}

const logo = (url?: string): Image.ImageLike | undefined => (url ? { source: url, fallback: Icon.Trophy } : undefined);

export default function MenuBar() {
  const { titleSource = "auto", showFantasy = true } = getPreferenceValues<Preferences.MenuBar>();
  const { data, isLoading, revalidate } = useCachedPromise(loadMenu, [showFantasy], { keepPreviousData: true });

  const teams = data?.teams ?? [];
  const leagues = data?.leagues ?? [];
  const live = teams.filter((t) => t.detail?.nextGame?.state === "in");
  const firstWithGame = teams.find((t) => t.detail?.nextGame);
  const firstFantasy = leagues.find((l) => l.line);

  const teamTitle = (t?: TeamRow) => (t?.detail?.nextGame ? gameLine(t.detail.nextGame, t.team.teamId) : undefined);
  let title: string | undefined;
  let icon: Image.ImageLike = Icon.Trophy;
  if (titleSource === "auto") {
    if (live[0]) {
      title = teamTitle(live[0]);
      icon = logo(live[0].team.logo) ?? Icon.Trophy;
    } else if (firstFantasy) {
      title = firstFantasy.line;
    } else if (firstWithGame) {
      title = teamTitle(firstWithGame);
      icon = logo(firstWithGame.team.logo) ?? Icon.Trophy;
    }
  } else if (titleSource === "team" && teams[0]) {
    title = teamTitle(teams[0]) ?? teams[0].team.abbreviation;
    icon = logo(teams[0].team.logo) ?? Icon.Trophy;
  } else if (titleSource === "fantasy") {
    title = firstFantasy?.line;
  }

  const openGame = (g?: Game, fallback?: string) => {
    const url = g?.url ?? fallback;
    if (url) open(url);
  };
  const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

  const isEmpty = teams.length === 0 && leagues.length === 0;

  return (
    <MenuBarExtra icon={icon} title={title} isLoading={isLoading} tooltip="Sports Tracker">
      {isEmpty && !isLoading && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title="Follow a team to get started" icon={Icon.Star} onAction={launch("find-teams")} />
          <MenuBarExtra.Item title="Add a fantasy league" icon={Icon.Plus} onAction={launch("add-fantasy-league")} />
        </MenuBarExtra.Section>
      )}

      {live.length > 0 && (
        <MenuBarExtra.Section title="Live">
          {live.map((t) => (
            <MenuBarExtra.Item
              key={t.team.key}
              icon={logo(t.team.logo)}
              title={teamTitle(t) ?? t.team.name}
              onAction={() => openGame(t.detail?.nextGame)}
            />
          ))}
        </MenuBarExtra.Section>
      )}

      {teams.length > 0 && (
        <MenuBarExtra.Section title="My Teams">
          {teams
            .filter((t) => t.detail?.nextGame?.state !== "in")
            .map((t) => (
              <MenuBarExtra.Item
                key={t.team.key}
                icon={logo(t.team.logo)}
                title={teamTitle(t) ?? `${t.team.abbreviation} · No game scheduled`}
                subtitle={t.detail?.record}
                tooltip={t.detail?.standing}
                onAction={() => openGame(t.detail?.nextGame, t.detail?.team.url)}
              />
            ))}
        </MenuBarExtra.Section>
      )}

      {showFantasy && leagues.length > 0 && (
        <MenuBarExtra.Section title="Fantasy">
          {leagues.map((l) => (
            <MenuBarExtra.Item
              key={l.league.key}
              icon={
                l.diff === undefined
                  ? Icon.Trophy
                  : {
                      source: Icon.CircleFilled,
                      tintColor: l.diff > 0 ? Color.Green : l.diff < 0 ? Color.Red : Color.SecondaryText,
                    }
              }
              title={l.line ?? l.snap?.leagueName ?? l.league.name}
              subtitle={l.line ? (l.snap?.leagueName ?? l.league.name) : l.snap ? "Set your team" : "Couldn't load"}
              onAction={() => (l.snap?.url ? open(l.snap.url) : launch("fantasy-leagues")())}
            />
          ))}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <MenuBarExtra.Item title="My Teams" icon={Icon.Star} onAction={launch("my-teams")} />
        <MenuBarExtra.Item title="Scoreboard" icon={Icon.List} onAction={launch("scoreboard")} />
        <MenuBarExtra.Item title="Fantasy Leagues" icon={Icon.Trophy} onAction={launch("fantasy-leagues")} />
        <MenuBarExtra.Item title="Configure Menu Bar…" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
