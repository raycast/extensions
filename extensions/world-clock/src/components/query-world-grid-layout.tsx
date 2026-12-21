import { Grid } from "@raycast/api";
import { useMemo } from "react";
import { filterTag } from "../utils/costants";
import { columns, rememberTag } from "../types/preferences";
import { StarredTimeZoneGridItem, TimeZoneGridItem } from "./time-zone-grid-item";
import { GridEmptyView } from "./grid-empty-view";
import { useStarTimezones } from "../hooks/useStarTimezones";
import { matchesStarred, searchCities, searchTimezones } from "../utils/city-timezones";

export function QueryWorldGridLayout(props: {
  tag: string;
  setTag: (tag: string) => void;
  searchText: string;
  setSearchText: (searchText: string) => void;
}) {
  const { tag, setTag, searchText, setSearchText } = props;
  const cities = useMemo(() => searchCities(searchText), [searchText]);
  // Raw timezones only show when no city matches, such as for "UTC" or "Europe/Rome".
  const timezones = useMemo(() => (cities.length === 0 ? searchTimezones(searchText) : []), [cities, searchText]);

  const { data: starTimezonesData, isLoading: starTimezonesLoading, mutate: starTimezonesMutate } = useStarTimezones();

  const mutate = async () => {
    await starTimezonesMutate();
  };

  const starTimezones = Array.isArray(starTimezonesData) ? starTimezonesData : [];
  // Keep each starred timezone's index, because its actions edit starTimezones by index.
  const starredIndexes = starTimezones.flatMap((value, index) => (matchesStarred(value, searchText) ? [index] : []));

  return (
    <Grid
      aspectRatio={"4/3"}
      inset={Grid.Inset.Zero}
      columns={parseInt(columns)}
      isLoading={starTimezonesLoading}
      searchBarPlaceholder={"Search timezones or cities"}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        starTimezones.length !== 0 ? (
          <Grid.Dropdown onChange={setTag} tooltip={"Filter tags"} storeValue={rememberTag}>
            {filterTag.map((value) => {
              return <Grid.Dropdown.Item key={value.value} title={value.title} value={value.value} icon={value.icon} />;
            })}
          </Grid.Dropdown>
        ) : null
      }
    >
      <GridEmptyView
        title={searchText ? "No cities or timezones" : "Search for a city or timezone"}
        command={true}
        extension={true}
        switchView={true}
      />
      {(tag === "All" || tag === "Starred") && (
        <Grid.Section title={"Starred"}>
          {starredIndexes.map((index) => {
            return (
              <StarredTimeZoneGridItem
                key={index}
                index={index}
                timezone={starTimezones[index]}
                starTimezones={starTimezones}
                mutate={mutate}
              />
            );
          })}
        </Grid.Section>
      )}
      {(tag === "All" || tag === "Other" || starTimezones.length === 0) && (
        <>
          <Grid.Section title={"Cities"}>
            {cities.map((city, index) => {
              return (
                <TimeZoneGridItem
                  key={index}
                  index={index}
                  timezone={city.timezone}
                  city={city}
                  starTimezones={starTimezones}
                  mutate={mutate}
                />
              );
            })}
          </Grid.Section>
          <Grid.Section title={"Timezones"}>
            {timezones.map((value, index) => {
              return (
                <TimeZoneGridItem
                  key={index}
                  index={index}
                  timezone={value}
                  starTimezones={starTimezones}
                  mutate={mutate}
                />
              );
            })}
          </Grid.Section>
        </>
      )}
    </Grid>
  );
}
