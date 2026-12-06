import { List, Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { GroupListItem, PreviewEmptyState } from "./components/PreviewItems";
import { PreviewState, loadPreviewState } from "./lib/previewPlusPlus";

type GroupFilter = "all" | "workspace" | "independent";

export default function OpenGroupCommand() {
  const [state, setState] = useState<PreviewState>({
    dbExists: true,
    workspaces: [],
    groups: [],
    lastActiveWorkspaceID: null,
    lastActiveGroupID: null,
  });
  const [filter, setFilter] = useState<GroupFilter>("all");
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(() => {
    setIsLoading(true);
    loadPreviewState()
      .then(setState)
      .catch((err) => {
        showToast({
          style: Toast.Style.Failure,
          title: "Failed to Load Preview++ Groups",
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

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
      {!hasVisibleItems && !isLoading ? (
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
                  onReload={reload}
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
                  onReload={reload}
                />
              ))}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
