import { List, Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  GroupListItem,
  PreviewEmptyState,
  WorkspaceListItem,
} from "./components/PreviewItems";
import { PreviewState, loadPreviewState } from "./lib/previewPlusPlus";

type KindFilter = "all" | "workspaces" | "groups";

export default function OpenWorkspaceOrGroupCommand() {
  const [state, setState] = useState<PreviewState>({
    dbExists: true,
    workspaces: [],
    groups: [],
    lastActiveWorkspaceID: null,
    lastActiveGroupID: null,
  });
  const [filter, setFilter] = useState<KindFilter>("all");
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(() => {
    setIsLoading(true);
    loadPreviewState()
      .then(setState)
      .catch((err) => {
        showToast({
          style: Toast.Style.Failure,
          title: "Failed to Load Preview++ Data",
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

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
      {!hasVisibleItems && !isLoading ? (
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
                  onReload={reload}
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
