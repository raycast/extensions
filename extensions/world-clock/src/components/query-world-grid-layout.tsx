import { Grid } from "@raycast/api";
import { useMemo, useState } from "react";
import { filterTag } from "../utils/costants";
import { cardStyle, columns, rememberTag } from "../types/preferences";
import { StarredTimeZoneGridItem, TimeZoneGridItem } from "./time-zone-grid-item";
import { GridEmptyView } from "./grid-empty-view";
import { useStarTimezones } from "../hooks/useStarTimezones";
import { allTimezones, searchCities } from "../utils/city-timezones";

export function QueryWorldGridLayout() {
  const [tag, setTag] = useState<string>("");
  const [searchText, setSearchText] = useState<string>("");
  const cities = useMemo(() => searchCities(searchText), [searchText]);

  const { data: starTimezonesData, isLoading: starTimezonesLoading, mutate: starTimezonesMutate } = useStarTimezones();

  const mutate = async () => {
    await starTimezonesMutate();
  };

  const starTimezones = Array.isArray(starTimezonesData) ? starTimezonesData : [];

  return (
    <Grid
      inset={Grid.Inset.Small}
      columns={parseInt(columns)}
      isLoading={starTimezonesLoading}
      searchBarPlaceholder={"Search timezones or cities"}
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setSearchText}
      throttle={true}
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
      <GridEmptyView title={"No timezones"} command={true} extension={true} />
      {(tag === "All" || tag === "Starred") && (
        <Grid.Section
          title={"Starred"}
          aspectRatio={cardStyle === "Icon" ? undefined : "4/3"}
          inset={cardStyle === "Icon" ? undefined : Grid.Inset.Zero}
        >
          {starTimezones.map((value, index) => {
            return (
              <StarredTimeZoneGridItem
                key={index}
                index={index}
                timezone={value}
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
          <Grid.Section title={starTimezones.length === 0 ? "All" : "Other"}>
            {allTimezones.map((value, index) => {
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
