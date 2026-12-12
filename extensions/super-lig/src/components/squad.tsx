import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getSquad } from "../api";
import { clubUrl } from "../lib/clubs";
import { LoadErrorView } from "./load-error";
import { Club, Player, PositionGroup } from "../types";

const GROUP_ORDER: PositionGroup[] = ["Goalkeepers", "Defenders", "Midfielders", "Forwards", "Others"];

const PlayerItem = ({ player, club }: { player: Player; club: Club }) => (
  <List.Item
    icon={player.flag ? { source: player.flag, tooltip: player.nationality ?? "" } : Icon.Person}
    title={player.name}
    subtitle={player.position}
    keywords={[player.position, player.nationality ?? "", player.jersey ?? ""]}
    accessories={[
      ...(player.injured ? [{ tag: { value: "Injured", color: Color.Red } }] : []),
      ...(player.age ? [{ text: `${player.age} yrs`, tooltip: player.height }] : []),
      { tag: player.jersey ? `#${player.jersey}` : "–" },
    ]}
    actions={
      <ActionPanel>
        <Action.OpenInBrowser title="Open Player Page" url={player.url} />
        <Action.OpenInBrowser title="Open Club Page" url={clubUrl(club)} />
        <Action.CopyToClipboard title="Copy Name" content={player.name} />
      </ActionPanel>
    }
  />
);

export function Squad({ club }: { club: Club }) {
  const {
    data: players = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getSquad, [club.id], { keepPreviousData: true });

  return (
    <List isLoading={isLoading} navigationTitle={`${club.name} Squad`} searchBarPlaceholder="Search players">
      {GROUP_ORDER.map((group) => {
        const members = players.filter((p) => p.positionGroup === group);

        return (
          members.length > 0 && (
            <List.Section key={group} title={group} subtitle={String(members.length)}>
              {members.map((player) => (
                <PlayerItem key={player.id} player={player} club={club} />
              ))}
            </List.Section>
          )
        );
      })}
      {error && !isLoading ? (
        <LoadErrorView title="Couldn't Load the Squad" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.TwoPeople} title={isLoading ? "Loading squad…" : "No squad listed"} />
      )}
    </List>
  );
}
