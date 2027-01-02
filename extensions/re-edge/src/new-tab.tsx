import { useState } from "react";
import { Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { EdgeActions, EdgeListItems } from "./components";
import EdgeProfileDropdown from "./components/EdgeProfileDropdown";
import { ALL_PROFILES_CACHE_KEY, DEFAULT_PROFILE_ID, DUMMY_PROFILE_NAME } from "./constants";
import { useHistorySearch } from "./hooks/useHistorySearch";
import { useTabSearch } from "./hooks/useTabSearch";
import { EdgeProfile } from "./types/interfaces";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

function orderProfiles(targetId: string, profiles: EdgeProfile[]): EdgeProfile[] {
  const copy = [...profiles];
  const idx = copy.findIndex((p) => p.id === targetId);
  if (idx > 0) {
    const [picked] = copy.splice(idx, 1);
    copy.unshift(picked);
  }
  return copy;
}

function ProfileHistorySection({ profile, searchText }: { profile: EdgeProfile; searchText?: string }) {
  const { data } = useHistorySearch(profile.id, searchText);
  if (!data || data.length === 0) return null;

  return (
    <List.Section key={profile.id} title={`History - ${profile.name}`}>
      {data.map((entry) => (
        <EdgeListItems.TabHistory key={`${profile.id}-${entry.id}`} entry={entry} profile={profile.id} />
      ))}
    </List.Section>
  );
}

export default function Command() {
  const [searchText, setSearchText] = useState<string>();
  const [profiles] = useCachedState<EdgeProfile[]>(ALL_PROFILES_CACHE_KEY, [
    { id: DEFAULT_PROFILE_ID, name: DUMMY_PROFILE_NAME },
  ]);
  const [profile] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data: tabs, isLoading, errorView, revalidate } = useTabSearch(searchText);

  if (errorView) {
    return errorView as React.ReactElement;
  }

  const orderedProfiles = orderProfiles(profile, profiles ?? [{ id: DEFAULT_PROFILE_ID, name: DUMMY_PROFILE_NAME }]);

  return (
    <List
      onSearchTextChange={setSearchText}
      isLoading={isLoading}
      throttle={true}
      searchBarPlaceholder="Search or open a new Microsoft Edge tab..."
      searchBarAccessory={<EdgeProfileDropdown />}
    >
      <List.Section key="new-tab" title="New Tab">
        <List.Item
          title={!searchText ? "Open Empty Tab" : `Search "${searchText}"`}
          icon={{ source: !searchText ? Icon.Plus : Icon.MagnifyingGlass }}
          actions={<EdgeActions.NewTab query={searchText} />}
        />
      </List.Section>
      {tabs && tabs.length > 0 ? (
        <List.Section key="open-tabs" title="Open Tabs - All">
          {tabs.map((tab) => (
            <EdgeListItems.TabList key={tab.key()} tab={tab} allTabs={tabs} onRefresh={revalidate} />
          ))}
        </List.Section>
      ) : null}
      {orderedProfiles.map((p) => (
        <ProfileHistorySection key={p.id} profile={p} searchText={searchText} />
      ))}
    </List>
  );
}
