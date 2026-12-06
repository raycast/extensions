import { List, Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  PreviewEmptyState,
  WorkspaceListItem,
} from "./components/PreviewItems";
import { PreviewState, loadPreviewState } from "./lib/previewPlusPlus";

export default function OpenWorkspaceCommand() {
  const [state, setState] = useState<PreviewState>({
    dbExists: true,
    workspaces: [],
    groups: [],
    lastActiveWorkspaceID: null,
    lastActiveGroupID: null,
  });
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(() => {
    setIsLoading(true);
    loadPreviewState()
      .then(setState)
      .catch((err) => {
        showToast({
          style: Toast.Style.Failure,
          title: "Failed to Load Preview++ Workspaces",
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Preview++ workspaces..."
    >
      {state.workspaces.length === 0 && !isLoading ? (
        <PreviewEmptyState dbExists={state.dbExists} />
      ) : (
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
      )}
    </List>
  );
}
