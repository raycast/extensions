import { Action, ActionPanel, Grid, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { competitionIds, getSeasons, getTeams } from "./api";
import ClubDetails from "./components/club";
import ErrorView from "./components/error_view";
import { mediaUrl } from "./utils";

// This season's Serie A clubs.
const getClubs = async () => {
  const [season] = await getSeasons(competitionIds.serieA);

  return getTeams(season.seasonId);
};

export default function Club() {
  const {
    data: clubs,
    error,
    isLoading,
    revalidate,
  } = usePromise(getClubs, []);

  return (
    <Grid throttle isLoading={isLoading} inset={Grid.Inset.Small}>
      {error && (
        <ErrorView
          type="grid"
          title="Couldn't Load the Clubs"
          error={error}
          onRetry={revalidate}
        />
      )}
      {clubs?.map((club) => {
        return (
          <Grid.Item
            key={club.teamId}
            title={club.shortName}
            content={mediaUrl(club.imagery.teamLogo) ?? ""}
            keywords={[club.officialName, club.mediaName, club.acronymName]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Club Details"
                  icon={Icon.Sidebar}
                  target={<ClubDetails club={club} />}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Grid>
  );
}
