import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { fetchTeams, Team } from "./api/espn";
import { ErrorView } from "./components/ErrorView";
import { teamIcon } from "./components/game";
import { TeamSchedule } from "./components/TeamSchedule";
import { useFollowedTeams } from "./lib/hooks";
import { LEAGUES, leagueByKey } from "./lib/leagues";
import { FollowedTeam, followTeam, unfollowTeam } from "./lib/storage";

export default function FindTeams() {
  const [leagueKey, setLeagueKey] = useCachedState("find-teams-league", LEAGUES[0].key);
  const league = leagueByKey(leagueKey) ?? LEAGUES[0];
  const {
    data: teams = [],
    isLoading,
    error,
    revalidate: reloadTeams,
  } = useCachedPromise((key: string) => fetchTeams(leagueByKey(key)!), [league.key]);
  const { data: followed = [], revalidate } = useFollowedTeams();
  const followedKeys = new Set(followed.map((t) => t.key));

  const toFollowed = (t: Team): FollowedTeam => ({
    key: `${league.key}:${t.id}`,
    leagueKey: league.key,
    teamId: t.id,
    name: t.name,
    abbreviation: t.abbreviation,
    logo: t.logo,
    color: t.color,
  });

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={`Search ${league.name} teams`}
      searchBarAccessory={
        <List.Dropdown tooltip="League" value={league.key} onChange={setLeagueKey}>
          {LEAGUES.map((l) => (
            <List.Dropdown.Item key={l.key} title={l.name} value={l.key} />
          ))}
        </List.Dropdown>
      }
    >
      {error && teams.length === 0 && (
        <ErrorView title={`Couldn't load ${league.name} teams`} error={error} onRetry={reloadTeams} />
      )}
      {teams.map((t) => {
        const ft = toFollowed(t);
        const isFollowed = followedKeys.has(ft.key);
        return (
          <List.Item
            key={t.id}
            icon={teamIcon(t.logo)}
            title={t.name}
            subtitle={t.abbreviation}
            keywords={[t.abbreviation, t.location ?? "", t.shortName]}
            accessories={isFollowed ? [{ tag: { value: "Following", color: Color.Green }, icon: Icon.Star }] : []}
            actions={
              <ActionPanel>
                {isFollowed ? (
                  <Action
                    title="Unfollow Team"
                    icon={Icon.StarDisabled}
                    style={Action.Style.Destructive}
                    onAction={async () => {
                      await unfollowTeam(ft.key);
                      await revalidate();
                      await showToast({ style: Toast.Style.Success, title: `Unfollowed ${t.name}` });
                    }}
                  />
                ) : (
                  <Action
                    title="Follow Team"
                    icon={Icon.Star}
                    onAction={async () => {
                      await followTeam(ft);
                      await revalidate();
                      await showToast({ style: Toast.Style.Success, title: `Following ${t.name}` });
                    }}
                  />
                )}
                <Action.Push title="Show Schedule" icon={Icon.Calendar} target={<TeamSchedule team={ft} />} />
                {t.url && <Action.OpenInBrowser title="Open on ESPN" url={t.url} />}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
