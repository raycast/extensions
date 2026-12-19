import { Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { ReactElement } from "react";
import { EdgeListItems, ErrorEmptyView } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { useWorkspaceSearch } from "./hooks/useWorkspaceSearch";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

export default function Command(): ReactElement {
  const [profile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data = [], isLoading, error, errorView, revalidate } = useWorkspaceSearch(profile);

  if (errorView) {
    return errorView as ReactElement;
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Microsoft Edge workspaces..."
      searchBarAccessory={<EdgeProfileDropDown />}
    >
      {error ? (
        <ErrorEmptyView title="Couldn't Load Workspaces" error={error} onRetry={revalidate} />
      ) : !isLoading && data.length === 0 ? (
        <List.EmptyView
          icon={Icon.Map}
          title="No Workspaces Found"
          description="Microsoft Edge Workspaces for this profile will appear here."
        />
      ) : (
        data.map((workspace) => <EdgeListItems.Workspace key={workspace.id} workspace={workspace} profile={profile} />)
      )}
    </List>
  );
}
