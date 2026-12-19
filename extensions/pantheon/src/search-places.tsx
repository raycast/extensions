import { ActionPanel, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { Place } from "./lib/types";
import OpenInPantheon from "./lib/open-in-pantheon";
import { LIMIT } from "./lib/config";

export default function SearchPlaces() {
  const {
    isLoading,
    data: places,
    pagination,
  } = useFetch(
    (options) =>
      `https://api.pantheon.world/place?` +
      new URLSearchParams({ offset: String(options.page * LIMIT), limit: LIMIT.toString() }).toString(),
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
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder={`Search places`}>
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
