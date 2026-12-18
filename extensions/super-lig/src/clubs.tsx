import { Action, ActionPanel, Grid, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getClubs } from "./api";
import { Squad } from "./components/squad";
import { clubUrl } from "./lib/clubs";
import { openCommand } from "./lib/launch";

export default function Clubs() {
  const { data: clubs = [], error, isLoading, revalidate } = useCachedPromise(getClubs, [], { keepPreviousData: true });

  return (
    <Grid isLoading={isLoading} columns={6} inset={Grid.Inset.Medium} searchBarPlaceholder="Search clubs">
      {clubs.map((club) => (
        <Grid.Item
          key={club.id}
          content={{ source: club.logo, tooltip: club.name }}
          title={club.shortName}
          keywords={[club.name, club.abbreviation]}
          actions={
            <ActionPanel>
              <Action.Push title="Show Squad" icon={Icon.TwoPeople} target={<Squad club={club} />} />
              <Action title="Show Fixtures" icon={Icon.Calendar} onAction={() => openCommand("fixtures", club.id)} />
              <Action.OpenInBrowser title="Open Club Page" url={clubUrl(club)} />
            </ActionPanel>
          }
        />
      ))}
      {error && !isLoading ? (
        <Grid.EmptyView
          icon={Icon.Warning}
          title="Couldn't Load the Clubs"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <Grid.EmptyView icon={Icon.Shield} title={isLoading ? "Loading clubs…" : "No clubs found"} />
      )}
    </Grid>
  );
}
