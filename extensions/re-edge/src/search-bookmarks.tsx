import { Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { ReactElement, useState } from "react";
import { EdgeListItems, ErrorEmptyView } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { useBookmarkSearch } from "./hooks/useBookmarkSearch";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

export default function Command(): ReactElement {
  const [searchText, setSearchText] = useState<string>();
  const [profile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data = [], isLoading, error, errorView, revalidate } = useBookmarkSearch(profile, searchText);

  if (errorView) {
    return errorView as ReactElement;
  }

  return (
    <List
      onSearchTextChange={setSearchText}
      isLoading={isLoading}
      throttle={true}
      searchBarPlaceholder="Search Microsoft Edge bookmarks..."
      searchBarAccessory={<EdgeProfileDropDown />}
    >
      {error ? (
        <ErrorEmptyView title="Couldn't Load Bookmarks" error={error} onRetry={revalidate} />
      ) : !isLoading && data.length === 0 ? (
        <List.EmptyView
          icon={Icon.Bookmark}
          title="No Bookmarks Found"
          description="No matching Microsoft Edge bookmarks for this profile."
        />
      ) : (
        data.map((e) => <EdgeListItems.TabHistory key={e.id} entry={e} profile={profile} />)
      )}
    </List>
  );
}
