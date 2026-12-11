import { Action, ActionPanel, Color, Icon, List, popToRoot, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchTeams } from "./api";
import { getTeamIcon, getTeamId, setTeamSelection, TeamSelection } from "./team";
import { getErrorMessage } from "./utils";

const ALL_TEAMS: TeamSelection = { id: "", name: "All Teams" };

async function switchTeam(team: TeamSelection) {
  setTeamSelection(team);
  await showToast({
    style: Toast.Style.Success,
    title: team.id ? `Switched to ${team.name}` : "Showing All Teams",
    message: "Widgets follow on their next refresh",
  });
  await popToRoot({ clearSearchBar: true });
}

export default function SwitchTeamCommand() {
  const {
    data: teams = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(fetchTeams, [], { keepPreviousData: true });
  const currentId = getTeamId();
  const current = { icon: { source: Icon.Checkmark, tintColor: Color.Green }, tooltip: "Current Team" };
  const sortedTeams = [...teams].sort((a, b) => a.attributes.name.localeCompare(b.attributes.name));

  if (error && teams.length === 0) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't Load Teams"
          description={`${getErrorMessage(error)}\nListing teams needs a global API token. A team-based token only reaches its own team.`}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {/* A way back when a team was picked with another token */}
              <Action title="Show All Teams" icon={Icon.TwoPeople} onAction={() => switchTeam(ALL_TEAMS)} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search teams">
      <List.Item
        icon={Icon.TwoPeople}
        title={ALL_TEAMS.name}
        subtitle="Everything your API token can access"
        accessories={currentId === "" ? [current] : []}
        actions={
          <ActionPanel>
            <Action title="Show All Teams" icon={Icon.TwoPeople} onAction={() => switchTeam(ALL_TEAMS)} />
          </ActionPanel>
        }
      />
      <List.Section title="Teams">
        {sortedTeams.map((team) => (
          <List.Item
            key={team.id}
            icon={getTeamIcon(team.attributes.logo_url?.startsWith("https://") ? team.attributes.logo_url : undefined)}
            title={team.attributes.name}
            keywords={[team.id]}
            accessories={[...(currentId === team.id ? [current] : []), { text: team.id, tooltip: "Team ID" }]}
            actions={
              <ActionPanel>
                <Action
                  title={`Switch to ${team.attributes.name}`}
                  icon={Icon.Switch}
                  onAction={() => switchTeam({ id: team.id, name: team.attributes.name })}
                />
                <Action.CopyToClipboard title="Copy Team ID" content={team.id} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
