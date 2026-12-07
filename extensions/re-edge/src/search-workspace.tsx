import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { ReactElement } from "react";
import { EdgeListItems } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { useWorkspaceSearch } from "./hooks/useWorkspaceSearch";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

export default function Command() {
  const [profile] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data, isLoading, errorView, revalidate } = useWorkspaceSearch();

  if (errorView) {
    return errorView as ReactElement;
  }

  return (
    <List isLoading={isLoading} searchBarAccessory={<EdgeProfileDropDown onProfileSelected={revalidate} />}>
      {data?.map((workspace) => (
        <EdgeListItems.Workspace key={workspace.id} workspace={workspace} profile={profile} />
      ))}
    </List>
  );
}
