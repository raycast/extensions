import { ActionPanel, Grid } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { Occupation } from "./lib/types";
import OpenInPantheon from "./lib/open-in-pantheon";
import { buildFtsQuery, LIMIT } from "./lib/config";
import { useState } from "react";

export default function ExploreOccupations() {
  const [searchText, setSearchText] = useState("");
  const ftsQuery = buildFtsQuery(searchText);
  const {
    isLoading,
    data: occupations,
    pagination,
  } = useFetch(
    (options) =>
      `https://api.pantheon.world/occupation?` +
      new URLSearchParams({ offset: String(options.page * LIMIT), limit: LIMIT.toString() }).toString() +
      (ftsQuery ? `&occupation=${encodeURIComponent(`fts.${ftsQuery}`)}` : ""),
    {
      mapResult(result: Occupation[]) {
        return {
          data: result,
          hasMore: result.length === LIMIT,
        };
      },
      keepPreviousData: true,
      initialData: [],
    },
  );

  return (
    <Grid
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder={`Search occupations`}
      columns={4}
      throttle
      onSearchTextChange={setSearchText}
    >
      {occupations.map((occupation, occupationIndex) => (
        <Grid.Item
          key={occupationIndex + "_" + occupation.id}
          content={`https://pantheon.world/images/occupations/pantheon-${occupation.occupation_slug}.webp`}
          title={occupation.occupation}
          subtitle={occupation.industry}
          actions={
            <ActionPanel>
              <OpenInPantheon path={`occupation/${occupation.occupation_slug}`} />
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}
