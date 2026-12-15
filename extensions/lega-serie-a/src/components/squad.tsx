import { Action, ActionPanel, Grid, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import groupBy from "lodash.groupby";
import { getSquad } from "../api";
import { Team } from "../types";
import ErrorView from "./error_view";
import Player from "./player";

export default function ClubSquad(props: { club: Team }) {
  const {
    data: players,
    isLoading,
    error,
    revalidate,
  } = usePromise(getSquad, [props.club]);

  // Goalkeepers first, through to forwards: the role is "1" to "4".
  const positions = Object.entries(groupBy(players, (p) => p.role)).sort(
    ([a], [b]) => Number(a) - Number(b),
  );

  return (
    <Grid
      throttle
      navigationTitle={`Squad | ${props.club.shortName} | Club`}
      isLoading={isLoading}
    >
      {error && (
        <ErrorView
          type="grid"
          title="Couldn't Load the Squad"
          error={error}
          onRetry={revalidate}
        />
      )}
      {positions.map(([role, members]) => (
        <Grid.Section title={members[0].roleLabel} key={role}>
          {members.map((member) => (
            <Grid.Item
              key={member.playerId}
              title={member.shortName}
              content={{
                source: member.playerImage ?? "player_placeholder.png",
                fallback: "player_placeholder.png",
              }}
              accessory={
                member.nationalityImage
                  ? {
                      icon: member.nationalityImage,
                      tooltip: member.nationality,
                    }
                  : undefined
              }
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Player Profile"
                    icon={Icon.Sidebar}
                    target={<Player {...member} />}
                  />
                </ActionPanel>
              }
            />
          ))}
        </Grid.Section>
      ))}
    </Grid>
  );
}
