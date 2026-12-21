import { List } from "@raycast/api";
import { useMemo } from "react";
import { filterTag } from "../utils/costants";
import { ListEmptyView } from "./list-empty-view";
import { StarredTimeZoneListItem, TimeZoneListItem } from "./time-zone-list-item";
import { useShowDetail } from "../hooks/useShowDetail";
import { rememberTag } from "../types/preferences";
import { useStarTimezones } from "../hooks/useStarTimezones";
import { matchesStarred, searchCities, searchTimezones } from "../utils/city-timezones";

export function QueryWorldListLayout(props: {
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

  const { data: showDetailData, mutate: showDetailMutate } = useShowDetail();
  const showDetail = useMemo(() => {
    return showDetailData || false;
  }, [showDetailData]);

  return (
    <List
      isShowingDetail={showDetail}
      isLoading={starTimezonesLoading}
      searchBarPlaceholder={"Search timezones or cities"}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        starTimezones.length !== 0 ? (
          <List.Dropdown onChange={setTag} tooltip={"Filter tags"} storeValue={rememberTag}>
            {filterTag.map((value) => {
              return <List.Dropdown.Item key={value.value} title={value.title} value={value.value} icon={value.icon} />;
            })}
          </List.Dropdown>
        ) : undefined
      }
    >
      <ListEmptyView
        title={searchText ? "No cities or timezones" : "Search for a city or timezone"}
        command={true}
        extension={true}
        switchView={true}
      />
      {(tag === "All" || tag === "Starred") && (
        <List.Section title={"Starred"}>
          {starredIndexes.map((index) => {
            return (
              <StarredTimeZoneListItem
                key={index}
                index={index}
                timezone={starTimezones[index]}
                starTimezones={starTimezones}
                mutate={mutate}
                showDetailMutate={showDetailMutate}
                showDetail={showDetail}
              />
            );
          })}
        </List.Section>
      )}
      {(tag === "All" || tag === "Other" || starTimezones.length === 0) && (
        <>
          <List.Section title={"Cities"}>
            {cities.map((city, index) => {
              return (
                <TimeZoneListItem
                  key={index}
                  index={index}
                  timezone={city.timezone}
                  city={city}
                  starTimezones={starTimezones}
                  mutate={mutate}
                  showDetailMutate={showDetailMutate}
                  showDetail={showDetail}
                />
              );
            })}
          </List.Section>
          <List.Section title={"Timezones"}>
            {timezones.map((value, index) => {
              return (
                <TimeZoneListItem
                  key={index}
                  index={index}
                  timezone={value}
                  starTimezones={starTimezones}
                  mutate={mutate}
                  showDetailMutate={showDetailMutate}
                  showDetail={showDetail}
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}
