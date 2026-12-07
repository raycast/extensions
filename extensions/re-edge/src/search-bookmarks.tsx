import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { ReactElement, useState } from "react";
import { EdgeListItems } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { useBookmarkSearch } from "./hooks/useBookmarkSearch";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

export default function Command(): ReactElement {
  const [searchText, setSearchText] = useState<string>();
  const [profile] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data, isLoading, errorView, revalidate } = useBookmarkSearch(searchText);

  if (errorView) {
    return errorView as ReactElement;
  }

  return (
    <List
      onSearchTextChange={setSearchText}
      isLoading={isLoading}
      throttle={true}
      searchBarAccessory={<EdgeProfileDropDown onProfileSelected={revalidate} />}
    >
      {data?.map((e) => (
        <EdgeListItems.TabHistory key={e.id} entry={e} profile={profile} />
      ))}
    </List>
  );
}
