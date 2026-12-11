import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { getStandings } from "./api";
import SeasonDropdown from "./components/season_dropdown";
import StandingV3 from "./components/standing";

export default function GetTables() {
  const [season, setSeason] = useState<string>();

  const { data: standing, isLoading } = usePromise(
    async (seasonId?: string) => (seasonId ? getStandings(seasonId) : []),
    [season],
  );

  return (
    <List
      throttle
      isLoading={isLoading || !season}
      searchBarAccessory={
        <SeasonDropdown selected={season} onSelect={setSeason} />
      }
      isShowingDetail={Boolean(standing?.length)}
    >
      <List.EmptyView
        title="No Table for This Season"
        description="Lega Serie A publishes tables from the 2023/24 season on."
      />
      <StandingV3 standing={standing} />
    </List>
  );
}
