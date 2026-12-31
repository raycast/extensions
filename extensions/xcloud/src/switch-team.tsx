import { Action, ActionPanel, Color, Icon, List, popToRoot, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ListEmpty } from "./components/list-empty";
import { api, getSelectedTeam, selectTeam } from "./lib/api";
import type { Team } from "./lib/types";

export default function SwitchTeam() {
  const { data, isLoading, error } = usePromise(
    async () => {
      const [teams, selected] = await Promise.all([api.teams(), getSelectedTeam()]);
      // Every other command keeps using the saved team, so never show another one as current
      const current = teams.find((team) => (selected ? team.uuid === selected.uuid : team.is_default));
      return { teams, currentUuid: current?.uuid, lost: selected && !current ? selected.name : undefined };
    },
    [],
    { failureToastOptions: { title: "Could not load your teams" } },
  );

  const choose = async (team: Team) => {
    await selectTeam(team);
    await showHUD(`Switched to ${team.name}`);
    await popToRoot();
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter teams">
      <ListEmpty error={error} isLoading={isLoading} title="No Teams Found" icon={Icon.TwoPeople} />
      <List.Section
        title="Teams"
        subtitle={
          data?.lost
            ? `Your token cannot open ${data.lost} any more. Choose another team`
            : "Missing one? Create a token that includes it"
        }
      >
        {data?.teams.map((team) => (
          <List.Item
            key={team.uuid}
            icon={Icon.TwoPeople}
            title={team.name}
            subtitle={team.role ?? undefined}
            accessories={
              team.uuid === data.currentUuid ? [{ tag: { value: "Current", color: Color.Green } }] : undefined
            }
            actions={
              <ActionPanel>
                <Action title="Switch to This Team" icon={Icon.Switch} onAction={() => choose(team)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
