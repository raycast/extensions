import { List } from "@raycast/api";
import { useState } from "react";
import {
  GroupListItem,
  PreviewEmptyState,
  PreviewErrorState,
  WorkspaceListItem,
} from "./components/PreviewItems";
import {
  filterGroups,
  filterWorkspaces,
  usePreviewState,
} from "./lib/previewPlusPlus";

type KindFilter = "all" | "workspaces" | "groups";

export default function OpenWorkspaceOrGroupCommand() {
  const { state, isLoading, error, revalidate, permissionView } =
    usePreviewState();
  const [filter, setFilter] = useState<KindFilter>("all");
  const [searchText, setSearchText] = useState("");

  if (permissionView) {
    return permissionView;
  }

  const showWorkspaces = filter === "all" || filter === "workspaces";
  const showGroups = filter === "all" || filter === "groups";
  const filteredWorkspaces = showWorkspaces
    ? filterWorkspaces(state.workspaces, searchText)
    : [];
  const filteredGroups = showGroups
    ? filterGroups(state.groups, searchText)
    : [];
  const hasVisibleItems =
    filteredWorkspaces.length > 0 || filteredGroups.length > 0;

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Preview++ workspaces and groups..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Type"
          value={filter}
          onChange={(val) => setFilter(val as KindFilter)}
        >
          <List.Dropdown.Item title="Workspaces & Groups" value="all" />
          <List.Dropdown.Item title="Workspaces Only" value="workspaces" />
          <List.Dropdown.Item title="Groups Only" value="groups" />
        </List.Dropdown>
      }
    >
      {error &&
      state.workspaces.length === 0 &&
      state.groups.length === 0 &&
      !isLoading ? (
        <PreviewErrorState error={error} onRetry={revalidate} />
      ) : !hasVisibleItems && !isLoading ? (
        <PreviewEmptyState dbExists={state.dbExists} />
      ) : (
        <>
          {filteredWorkspaces.length > 0 ? (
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
          ) : null}

          {filteredGroups.length > 0 ? (
            <List.Section title="Groups" subtitle={`${filteredGroups.length}`}>
              {filteredGroups.map((group) => (
                <GroupListItem
                  key={group.id}
                  group={group}
                  state={state}
                  workspaces={state.workspaces}
                  onReload={revalidate}
                />
              ))}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
