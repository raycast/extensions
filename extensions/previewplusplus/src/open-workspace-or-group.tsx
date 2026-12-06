import { List } from "@raycast/api";
import { useState } from "react";
import {
  GroupListItem,
  PreviewEmptyState,
  PreviewErrorState,
  WorkspaceListItem,
} from "./components/PreviewItems";
import { usePreviewState } from "./lib/previewPlusPlus";

type KindFilter = "all" | "workspaces" | "groups";

export default function OpenWorkspaceOrGroupCommand() {
  const { state, isLoading, error, revalidate, permissionView } =
    usePreviewState();
  const [filter, setFilter] = useState<KindFilter>("all");

  if (permissionView) {
    return permissionView;
  }

  const showWorkspaces = filter === "all" || filter === "workspaces";
  const showGroups = filter === "all" || filter === "groups";
  const hasVisibleItems =
    (showWorkspaces && state.workspaces.length > 0) ||
    (showGroups && state.groups.length > 0);

  return (
    <List
      isLoading={isLoading}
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
      {error && !hasVisibleItems && !isLoading ? (
        <PreviewErrorState error={error} onRetry={revalidate} />
      ) : !hasVisibleItems && !isLoading ? (
        <PreviewEmptyState dbExists={state.dbExists} />
      ) : (
        <>
          {showWorkspaces && state.workspaces.length > 0 ? (
            <List.Section
              title="Workspaces"
              subtitle={`${state.workspaces.length}`}
            >
              {state.workspaces.map((ws) => (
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

          {showGroups && state.groups.length > 0 ? (
            <List.Section title="Groups" subtitle={`${state.groups.length}`}>
              {state.groups.map((group) => (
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
