import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { TeamDetail } from "./api/espn";
import { GameDetail } from "./components/GameDetail";
import { matchupTitle, scorelineMarkdown, teamIcon } from "./components/game";
import { TeamSchedule } from "./components/TeamSchedule";
import { useFollowedTeams } from "./lib/hooks";
import { GameLaunchContext, openCommand } from "./lib/launch";
import { leagueByKey } from "./lib/leagues";
import { FollowedTeam, moveTeam, unfollowTeam } from "./lib/storage";
import { loadTeamRows } from "./lib/summary";

async function loadDetails(teams: FollowedTeam[]): Promise<Record<string, TeamDetail | { error: string }>> {
  const rows = await loadTeamRows(teams);
  return Object.fromEntries(rows.map((r) => [r.team.key, r.detail ?? { error: r.error ?? "Couldn't load" }]));
}

export default function Command({ launchContext }: LaunchProps<{ launchContext?: GameLaunchContext }>) {
  return launchContext?.eventId ? <GameDetail {...launchContext} isRoot /> : <MyTeams />;
}

function MyTeams() {
  const { data: teams = [], isLoading: loadingTeams, revalidate: reloadTeams } = useFollowedTeams();
  const {
    data: details = {},
    isLoading: loadingDetails,
    revalidate: reloadDetails,
  } = useCachedPromise(loadDetails, [teams], { execute: teams.length > 0, keepPreviousData: true });

  const findTeams = openCommand("find-teams");

  return (
    <List
      isLoading={loadingTeams || loadingDetails}
      isShowingDetail={teams.length > 0}
      searchBarPlaceholder="Filter your teams"
    >
      <List.EmptyView
        icon={Icon.Star}
        title="You're not following any teams yet"
        description="Press Enter to find teams to follow."
        actions={
          <ActionPanel>
            <Action title="Find Teams" icon={Icon.MagnifyingGlass} onAction={findTeams} />
          </ActionPanel>
        }
      />
      {teams.map((t, i) => {
        const d = details[t.key];
        const detail = d && !("error" in d) ? d : undefined;
        const game = detail?.nextGame;
        const league = leagueByKey(t.leagueKey);
        const accessories: List.Item.Accessory[] = [];
        if (game?.state === "in") accessories.push({ tag: { value: "LIVE", color: Color.Red } });
        if (d && "error" in d)
          accessories.push({ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: d.error });

        const markdown = [
          `## ${t.name}`,
          detail?.record ? `**${detail.record}**${detail.standing ? ` · ${detail.standing}` : ""}` : "",
          "",
          game ? scorelineMarkdown(game) : "_No upcoming game scheduled._",
        ].join("\n");

        return (
          <List.Item
            key={t.key}
            icon={teamIcon(t.logo)}
            title={t.abbreviation}
            subtitle={detail?.record}
            keywords={[t.name, league?.short ?? ""]}
            accessories={accessories}
            detail={
              <List.Item.Detail
                markdown={markdown}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="League" text={league?.name ?? t.leagueKey} />
                    {detail?.standing && <List.Item.Detail.Metadata.Label title="Standing" text={detail.standing} />}
                    {game && (
                      <List.Item.Detail.Metadata.TagList
                        title={{ pre: "Next Game", in: "Current Game", post: "Latest Game" }[game.state]}
                      >
                        <List.Item.Detail.Metadata.TagList.Item
                          text={matchupTitle(game)}
                          color={game.state === "in" ? Color.Red : undefined}
                        />
                      </List.Item.Detail.Metadata.TagList>
                    )}
                    {game && <List.Item.Detail.Metadata.Label title="Status" text={game.detail} />}
                    {game?.broadcast && <List.Item.Detail.Metadata.Label title="TV" text={game.broadcast} />}
                    {game?.venue && <List.Item.Detail.Metadata.Label title="Venue" text={game.venue} />}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.Push title="Show Schedule" icon={Icon.Calendar} target={<TeamSchedule team={t} />} />
                {game && (
                  <Action.Push
                    title="Show Box Score"
                    icon={Icon.BarChart}
                    target={<GameDetail leagueKey={t.leagueKey} eventId={game.id} />}
                  />
                )}
                {game?.url && <Action.OpenInBrowser title="Open Game on ESPN" url={game.url} />}
                {detail?.team.url && <Action.OpenInBrowser title="Open Team on ESPN" url={detail.team.url} />}
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={reloadDetails}
                />
                <ActionPanel.Section>
                  {i > 0 && (
                    <Action
                      title="Move up"
                      icon={Icon.ArrowUp}
                      shortcut={{
                        macOS: { modifiers: ["cmd", "opt"], key: "arrowUp" },
                        Windows: { modifiers: ["ctrl", "alt"], key: "arrowUp" },
                      }}
                      onAction={async () => {
                        await moveTeam(t.key, -1);
                        await reloadTeams();
                      }}
                    />
                  )}
                  {i < teams.length - 1 && (
                    <Action
                      title="Move Down"
                      icon={Icon.ArrowDown}
                      shortcut={{
                        macOS: { modifiers: ["cmd", "opt"], key: "arrowDown" },
                        Windows: { modifiers: ["ctrl", "alt"], key: "arrowDown" },
                      }}
                      onAction={async () => {
                        await moveTeam(t.key, 1);
                        await reloadTeams();
                      }}
                    />
                  )}
                  <Action
                    title="Find More Teams"
                    icon={Icon.MagnifyingGlass}
                    shortcut={Keyboard.Shortcut.Common.New}
                    onAction={findTeams}
                  />
                  <Action
                    title="Unfollow Team"
                    icon={Icon.StarDisabled}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      await unfollowTeam(t.key);
                      await reloadTeams();
                    }}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
