import { getPreferenceValues, List } from "@raycast/api";
import { useState } from "react";
import { Preferences } from "./interfaces";
import { ChromeListItems, FullDiskAccessItem } from "./components";
import { useTabSearch } from "./hooks/useTabSearch";
import { CHROME_PROFILE_KEY, DEFAULT_CHROME_PROFILE_ID } from "./constants";
import { useHistorySearch } from "./hooks/useHistorySearch";
import { useCachedState } from "@raycast/utils";
import { groupEntriesByDate } from "./search-history";
import ChromeProfileDropDown from "./components/ChromeProfileDropdown";
import { useBookmarkSearch } from "./hooks/useBookmarkSearch";

export default function Command() {
  const { useOriginalFavicon } = getPreferenceValues<Preferences>();
  const [searchText, setSearchText] = useState("");
  const [profile] = useCachedState<string>(CHROME_PROFILE_KEY, DEFAULT_CHROME_PROFILE_ID);

  const { data: tabData, isLoading: isLoadingTab, revalidate: revalidateTabs } = useTabSearch(searchText);

  const {
    data: historyData = [],
    needsFullDiskAccess: historyNeedsAccess,
    isLoading: isLoadingHistory,
    revalidate: revalidateHistory,
  } = useHistorySearch(profile, searchText);

  const {
    data: bookmarkData,
    needsFullDiskAccess: bookmarksNeedAccess,
    isLoading: isLoadingBookmark,
    revalidate: revalidateBookmark,
    visitItem: visitBookmark,
    resetRanking: resetBookmarkRanking,
  } = useBookmarkSearch(profile, searchText);

  const revalidate = (profile: string) => {
    revalidateHistory?.(profile);
    revalidateBookmark(profile);
  };

  return (
    <List
      // loading appears not to matter, but leaving it case it handles a case that I'm unaware of
      isLoading={isLoadingTab || isLoadingHistory || isLoadingBookmark}
      onSearchTextChange={setSearchText}
      throttle={true}
      searchBarAccessory={<ChromeProfileDropDown onProfileSelected={revalidate} />}
    >
      {/* use Item for titles instead of sections for explicit feedback that the list is empty */}
      <List.Section title="Tabs">
        {isLoadingTab ? (
          <List.Item title="Loading tabs..." key={"loading tab list item"} />
        ) : tabData.length === 0 ? (
          <List.Item title="No tabs found" key={"empty tab list item"} />
        ) : (
          tabData.map((tab) => (
            <ChromeListItems.TabList
              key={tab.key()}
              tab={tab}
              useOriginalFavicon={useOriginalFavicon}
              onTabsChanged={revalidateTabs}
            />
          ))
        )}
      </List.Section>

      {historyData.length === 0 ? (
        <List.Section title="History">
          {historyNeedsAccess ? (
            <FullDiskAccessItem subtitle="To search your history" />
          ) : (
            <List.Item title="No history found" />
          )}
        </List.Section>
      ) : (
        Array.from(groupEntriesByDate(historyData).entries(), ([groupDate, group]) => (
          <List.Section title={"History " + groupDate} key={groupDate}>
            {group.map((e) => (
              <ChromeListItems.TabHistory key={e.id} entry={e} profile={profile} type="History" />
            ))}
          </List.Section>
        ))
      )}

      <List.Section title="Bookmarks">
        {bookmarksNeedAccess ? (
          <FullDiskAccessItem subtitle="To search your bookmarks" />
        ) : bookmarkData.length === 0 ? (
          <List.Item title="No bookmarks found" key={"empty bookmark list item"} />
        ) : (
          bookmarkData.map((e) => (
            <ChromeListItems.TabHistory
              key={e.id}
              entry={e}
              profile={profile}
              type="Bookmark"
              onVisit={() => visitBookmark(e)}
              onResetRanking={() => resetBookmarkRanking(e)}
            />
          ))
        )}
      </List.Section>
    </List>
  );
}
