import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { getStandings } from "./api";
import ErrorView from "./components/error_view";
import SeasonDropdown, { useSeasons } from "./components/season_dropdown";
import StandingV3 from "./components/standing";

export default function GetTables() {
  const seasons = useSeasons();
  const [selected, setSelected] = useState<string>();
  // The newest season until one is picked.
  const seasonId = selected ?? seasons.data?.[0]?.seasonId;

  const standings = usePromise(getStandings, [seasonId ?? ""], {
    execute: Boolean(seasonId),
  });

  return (
    <List
      throttle
      isLoading={seasons.isLoading || standings.isLoading}
      searchBarAccessory={
        <SeasonDropdown
          seasons={seasons.data}
          selected={seasonId}
          onSelect={setSelected}
        />
      }
      isShowingDetail={Boolean(standings.data?.length)}
    >
      {seasons.error ? (
        <ErrorView
          title="Couldn't Load the Seasons"
          error={seasons.error}
          onRetry={seasons.revalidate}
        />
      ) : standings.error ? (
        <ErrorView
          title="Couldn't Load the Table"
          error={standings.error}
          onRetry={standings.revalidate}
        />
      ) : (
        <List.EmptyView
          title="No Table for This Season"
          description="Lega Serie A publishes tables from the 2023/24 season on."
        />
      )}
      <StandingV3 standing={standings.data} />
    </List>
  );
}
