import { List } from "@raycast/api";
import { useState } from "react";
import {
  PreviewEmptyState,
  PreviewErrorState,
  WorkspaceListItem,
} from "./components/PreviewItems";
import { filterWorkspaces, usePreviewState } from "./lib/previewPlusPlus";

export default function OpenWorkspaceCommand() {
  const { state, isLoading, error, revalidate, permissionView } =
    usePreviewState();
  const [searchText, setSearchText] = useState("");

  if (permissionView) {
    return permissionView;
  }

  const filteredWorkspaces = filterWorkspaces(state.workspaces, searchText);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Preview++ workspaces..."
    >
      {error && state.workspaces.length === 0 && !isLoading ? (
        <PreviewErrorState error={error} onRetry={revalidate} />
      ) : filteredWorkspaces.length === 0 && !isLoading ? (
        <PreviewEmptyState dbExists={state.dbExists} />
      ) : (
        <List.Section
          title="Workspaces"
          subtitle={`${filteredWorkspaces.length}`}
        >
          {filteredWorkspaces.map((ws) => (
            <WorkspaceListItem
              key={ws.id}
              workspace={ws}
              groups={state.groups}
              state={state}
              onReload={revalidate}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
