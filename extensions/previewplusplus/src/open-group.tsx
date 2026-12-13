import { List } from "@raycast/api";
import { useState } from "react";
import {
  GroupListItem,
  PreviewEmptyState,
  PreviewErrorState,
} from "./components/PreviewItems";
import { usePreviewState } from "./lib/previewPlusPlus";

type GroupFilter = "all" | "workspace" | "independent";

export default function OpenGroupCommand() {
  const { state, isLoading, error, revalidate, permissionView } =
    usePreviewState();
  const [filter, setFilter] = useState<GroupFilter>("all");

  if (permissionView) {
    return permissionView;
  }

  const workspaceGroups = state.groups.filter((g) => Boolean(g.workspace_id));
  const independentGroups = state.groups.filter((g) => !g.workspace_id);
  const showWS = filter === "all" || filter === "workspace";
  const showInd = filter === "all" || filter === "independent";
  const hasVisibleItems =
    (showWS && workspaceGroups.length > 0) ||
    (showInd && independentGroups.length > 0);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Preview++ groups..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Groups"
          value={filter}
          onChange={(val) => setFilter(val as GroupFilter)}
        >
          <List.Dropdown.Item title="All Groups" value="all" />
          <List.Dropdown.Item title="Workspace Groups" value="workspace" />
          <List.Dropdown.Item title="Independent Groups" value="independent" />
        </List.Dropdown>
      }
    >
      {error && !hasVisibleItems && !isLoading ? (
        <PreviewErrorState error={error} onRetry={revalidate} />
      ) : !hasVisibleItems && !isLoading ? (
        <PreviewEmptyState dbExists={state.dbExists} />
      ) : (
        <>
          {showWS && workspaceGroups.length > 0 ? (
            <List.Section
              title="Workspace Groups"
              subtitle={`${workspaceGroups.length}`}
            >
              {workspaceGroups.map((group) => (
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

          {showInd && independentGroups.length > 0 ? (
            <List.Section
              title="Independent Groups"
              subtitle={`${independentGroups.length}`}
            >
              {independentGroups.map((group) => (
                <GroupListItem
                  key={group.id}
                  group={group}
                  state={state}
                  workspaces={state.workspaces}
                  showParentPrefix={false}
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
