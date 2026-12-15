import {
  Action,
  ActionPanel,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  openSnapState,
  pluralize,
  readWorkspaceSummaries,
  SNAPSTATE_DOWNLOAD_URL,
  WorkspaceSummary,
  workspaceAccessory,
} from "./lib";

export default function RestoreWorkspace() {
  const { data, error, isLoading } = usePromise(readWorkspaceSummaries);
  const workspaces: WorkspaceSummary[] = data ?? [];
  const loadError = error
    ? "Open SnapState to repair the local workspace index, then try again."
    : null;

  async function restore(workspace: WorkspaceSummary) {
    try {
      await openSnapState("restore", { workspace: workspace.id });
      await showToast({
        style: Toast.Style.Success,
        title: `Restoring ${workspace.name}`,
        message: "SnapState is bringing the workspace back.",
      });
    } catch (error) {
      await showFailureToast(error, {
        title: "SnapState is not available",
        message: "Install or launch SnapState, then try again.",
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Restore a SnapState workspace"
    >
      {!isLoading && loadError ? (
        <List.EmptyView
          icon="icon.png"
          title="Couldn't read SnapState workspaces"
          description={loadError}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Get SnapState"
                url={SNAPSTATE_DOWNLOAD_URL}
              />
            </ActionPanel>
          }
        />
      ) : !isLoading && workspaces.length === 0 ? (
        <List.EmptyView
          icon="icon.png"
          title="No SnapState workspaces yet"
          description="Open SnapState once, save a workspace, and it will appear here."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Get SnapState"
                url={SNAPSTATE_DOWNLOAD_URL}
              />
            </ActionPanel>
          }
        />
      ) : (
        workspaces.map((workspace) => (
          <List.Item
            key={workspace.id}
            icon="icon.png"
            title={workspace.name}
            subtitle={workspaceAccessory(workspace)}
            accessories={[{ text: pluralize(workspace.windowCount, "window") }]}
            actions={
              <ActionPanel>
                <Action
                  title="Restore Workspace"
                  icon={Icon.Play}
                  onAction={() => restore(workspace)}
                />
                <Action.OpenInBrowser
                  title="Get SnapState"
                  url={SNAPSTATE_DOWNLOAD_URL}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
