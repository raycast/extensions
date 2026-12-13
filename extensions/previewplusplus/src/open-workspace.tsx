import { List } from "@raycast/api";
import {
  PreviewEmptyState,
  PreviewErrorState,
  WorkspaceListItem,
} from "./components/PreviewItems";
import { usePreviewState } from "./lib/previewPlusPlus";

export default function OpenWorkspaceCommand() {
  const { state, isLoading, error, revalidate, permissionView } =
    usePreviewState();

  if (permissionView) {
    return permissionView;
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Preview++ workspaces..."
    >
      {error && state.workspaces.length === 0 && !isLoading ? (
        <PreviewErrorState error={error} onRetry={revalidate} />
      ) : state.workspaces.length === 0 && !isLoading ? (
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
              onReload={revalidate}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
