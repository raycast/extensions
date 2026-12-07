import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { ReactElement, useState } from "react";
import { EdgeListItems } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { useHistorySearch } from "./hooks/useHistorySearch";
import { GroupedEntries, HistoryEntry } from "./types/interfaces";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

const groupEntries = (allEntries?: HistoryEntry[]): GroupedEntries =>
  allEntries
    ? allEntries.reduce((acc, cur) => {
        const d = new Date(cur.lastVisited);
        const title = isNaN(d.getTime())
          ? "Earlier"
          : d.toLocaleDateString(undefined, {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            });
        const entries = acc.get(title) ?? [];
        entries.push(cur);
        acc.set(title, entries);
        return acc;
      }, new Map<string, HistoryEntry[]>())
    : new Map<string, HistoryEntry[]>();

export default function Command(): ReactElement {
  const [searchText, setSearchText] = useState<string>();
  const [profile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data, isLoading, errorView, revalidate } = useHistorySearch(profile, searchText);

  if (errorView) {
    return errorView as ReactElement;
  }

  const groupedEntries = groupEntries(data);
  const groups = Array.from(groupedEntries.keys());

  return (
    <List
      onSearchTextChange={setSearchText}
      isLoading={isLoading}
      throttle={true}
      searchBarAccessory={<EdgeProfileDropDown onProfileSelected={revalidate} />}
    >
      {groups.map((group) => (
        <List.Section title={group} key={group}>
          {groupedEntries.get(group)?.map((e) => (
            <EdgeListItems.TabHistory key={e.id} entry={e} profile={profile} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
