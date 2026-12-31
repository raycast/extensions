import { ActionPanel, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { Place } from "./lib/types";
import OpenInPantheon from "./lib/open-in-pantheon";
import { buildFtsQuery, LIMIT } from "./lib/config";
import { useState } from "react";

export default function ExplorePlaces() {
  const [searchText, setSearchText] = useState("");
  const ftsQuery = buildFtsQuery(searchText);
  const {
    isLoading,
    data: places,
    pagination,
  } = useFetch(
    (options) =>
      `https://api.pantheon.world/place?` +
      new URLSearchParams({ offset: String(options.page * LIMIT), limit: LIMIT.toString() }).toString() +
      (ftsQuery ? `&place=${encodeURIComponent(`fts.${ftsQuery}`)}` : ""),
    {
      mapResult(result: Place[]) {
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
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder={`Search places`}
      throttle
      onSearchTextChange={setSearchText}
    >
      {places.map((place, placeIndex) => (
        <List.Item
          key={placeIndex + "_" + place.id}
          icon={
            place.country
              ? `https://pantheon.world/images/icons/country/${place.country.toLowerCase().replaceAll(" ", "-")}.svg`
              : Icon.Pin
          }
          title={place.place}
          subtitle={place.slug}
          accessories={[{ tag: place.country }]}
          actions={
            <ActionPanel>
              <OpenInPantheon path={`place/${place.slug}`} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
