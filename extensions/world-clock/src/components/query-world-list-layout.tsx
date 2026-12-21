import { List } from "@raycast/api";
import { useMemo, useState } from "react";
import { filterTag } from "../utils/costants";
import { ListEmptyView } from "./list-empty-view";
import { StarredTimeZoneListItem, TimeZoneListItem } from "./time-zone-list-item";
import { useShowDetail } from "../hooks/useShowDetail";
import { rememberTag } from "../types/preferences";
import { useStarTimezones } from "../hooks/useStarTimezones";
import { allTimezones, searchCities } from "../utils/city-timezones";

export function QueryWorldListLayout() {
  const [tag, setTag] = useState<string>("");
  const [searchText, setSearchText] = useState<string>("");
  const cities = useMemo(() => searchCities(searchText), [searchText]);

  const { data: starTimezonesData, isLoading: starTimezonesLoading, mutate: starTimezonesMutate } = useStarTimezones();

  const mutate = async () => {
    await starTimezonesMutate();
  };

  const starTimezones = Array.isArray(starTimezonesData) ? starTimezonesData : [];

  const { data: showDetailData, mutate: showDetailMutate } = useShowDetail();
  const showDetail = useMemo(() => {
    return showDetailData || false;
  }, [showDetailData]);

  return (
    <List
      isShowingDetail={showDetail}
      isLoading={starTimezonesLoading}
      searchBarPlaceholder={"Search timezones or cities"}
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setSearchText}
      throttle={true}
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
      <ListEmptyView title={"No timezones"} command={true} extension={true} />
      {(tag === "All" || tag === "Starred") && (
        <List.Section title={"Starred"}>
          {starTimezones.map((value, index) => {
            return (
              <StarredTimeZoneListItem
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
          <List.Section title={starTimezones.length === 0 ? "All" : "Other"}>
            {allTimezones.map((value, index) => {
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
