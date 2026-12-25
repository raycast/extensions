import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchSchedule } from "../api/espn";
import { leagueByKey } from "../lib/leagues";
import { FollowedTeam } from "../lib/storage";
import { GameDetail } from "./GameDetail";
import { ErrorView } from "./ErrorView";
import { matchupTitle, resultFor, stateTag, teamIcon } from "./game";

export function TeamSchedule({ team }: { team: FollowedTeam }) {
  const league = leagueByKey(team.leagueKey);
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    (key: string, id: string) => fetchSchedule(leagueByKey(key)!, id),
    [team.leagueKey, team.teamId],
    { execute: !!league },
  );

  const upcoming = data.filter((g) => g.state !== "post");
  const past = data.filter((g) => g.state === "post").reverse();

  const item = (g: (typeof data)[number]) => {
    const opponent = g.home.team.id === team.teamId ? g.away : g.home;
    const result = resultFor(g, team.teamId);
    return (
      <List.Item
        key={g.id}
        icon={teamIcon(opponent.team.logo)}
        title={matchupTitle(g)}
        subtitle={g.state === "pre" ? g.broadcast : undefined}
        accessories={[result ? { tag: { value: result.text, color: result.color } } : stateTag(g)]}
        actions={
          <ActionPanel>
            <Action.Push
              title="Show Box Score"
              icon={Icon.BarChart}
              target={<GameDetail leagueKey={team.leagueKey} eventId={g.id} />}
            />
            {g.url && <Action.OpenInBrowser title="Open Game on ESPN" url={g.url} />}
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={isLoading} navigationTitle={`${team.name} Schedule`} searchBarPlaceholder="Filter games">
      <List.Section title="Upcoming & Live">{upcoming.map(item)}</List.Section>
      <List.Section title="Results">{past.map(item)}</List.Section>
      {error && data.length === 0 ? (
        <ErrorView title="Couldn't load the schedule" error={error} onRetry={revalidate} />
      ) : (
        !isLoading &&
        data.length === 0 && (
          <List.EmptyView icon={Icon.Calendar} title="No games found" description="The season may not have started." />
        )
      )}
    </List>
  );
}
