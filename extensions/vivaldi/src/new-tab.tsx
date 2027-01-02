import { useState } from "react";
import { getPreferenceValues, Icon, List } from "@raycast/api";
import { useHistorySearch } from "./hooks/useHistorySearch";
import { VivaldiActions, VivaldiListItems } from "./components";
import { useTabSearch } from "./hooks/useTabSearch";
import { VivaldiProfile, HistoryEntry, Preferences, SearchResult, Tab } from "./interfaces";
import { VIVALDI_PROFILE_KEY, VIVALDI_PROFILES_KEY, DEFAULT_VIVALDI_PROFILE_ID } from "./constants";
import { useCachedState } from "@raycast/utils";
import VivaldiProfileDropDown from "./components/VivaldiProfileDropdown";

type HistoryContainer = {
  profile: VivaldiProfile;
} & SearchResult<HistoryEntry>;

function orderByLastVisited(targetId: string, container?: HistoryContainer[]): HistoryContainer[] {
  const element = container?.findIndex((e) => e.profile.id === targetId);
  if (element && container) {
    container.unshift(container.splice(element, 1)[0]);
  }
  return container ?? [];
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [profiles] = useCachedState<VivaldiProfile[]>(VIVALDI_PROFILES_KEY);
  const tabs = useTabSearch();

  // NewTab calls one history hook per profile, so it has to remount when the list of profiles changes. The search text
  // and the open tabs are kept here to survive that.
  return (
    <NewTab
      key={profiles?.map((p) => p.id).join()}
      profiles={profiles}
      tabs={tabs}
      searchText={searchText}
      setSearchText={setSearchText}
    />
  );
}

function NewTab({
  profiles,
  tabs,
  searchText,
  setSearchText,
}: {
  profiles?: VivaldiProfile[];
  tabs: SearchResult<Tab>;
  searchText: string;
  setSearchText: (text: string) => void;
}) {
  const [profile] = useCachedState(VIVALDI_PROFILE_KEY, DEFAULT_VIVALDI_PROFILE_ID);
  const profileHistories = profiles?.map((p) => ({ ...useHistorySearch(p.id, searchText), profile: p }));
  const { data: dataTab, isLoading: isLoadingTab, errorView: errorViewTab } = tabs;
  const { useOriginalFavicon } = getPreferenceValues<Preferences>();

  if (errorViewTab || profileHistories?.some((p) => p.errorView)) {
    const errorViewHistory = profileHistories?.find((p) => p.errorView)?.errorView;
    return <>{errorViewTab || errorViewHistory}</>;
  }

  return (
    <List
      searchText={searchText}
      onSearchTextChange={setSearchText}
      isLoading={isLoadingTab || profileHistories?.find((p) => p.isLoading)?.isLoading}
      searchBarAccessory={<VivaldiProfileDropDown />}
    >
      <List.Section key={"new-tab"} title={"New Tab"}>
        <List.Item
          title={!searchText ? "Open Empty Tab" : `Search "${searchText}"`}
          icon={{ source: !searchText ? Icon.Plus : Icon.MagnifyingGlass }}
          actions={<VivaldiActions.NewTab query={searchText} />}
        />
      </List.Section>
      <List.Section key={"open-tabs"} title={"Open Tabs - All"}>
        {dataTab?.map((tab) => (
          <VivaldiListItems.TabList key={tab.key()} tab={tab} useOriginalFavicon={useOriginalFavicon} />
        ))}
      </List.Section>
      {orderByLastVisited(profile, profileHistories).map((p) => (
        <List.Section key={p.profile.id} title={`History - ${p.profile.name}`}>
          {p.data?.map((e) => (
            <VivaldiListItems.TabHistory key={`${p.profile.id}-${e.id}`} entry={e} profile={p.profile.id} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
