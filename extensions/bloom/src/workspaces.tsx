import { useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  BloomWorkspace,
  duplicateWorkspace,
  fetchWorkspaces,
  getLayoutIcon,
  OpenMode,
  openWorkspace,
  removeWorkspace,
} from "./lib/bloom";

function DuplicateWorkspaceForm({ workspace, onDuplicated }: { workspace: BloomWorkspace; onDuplicated: () => void }) {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();

  async function handleSubmit(values: { newName: string }) {
    const trimmed = values.newName.trim();
    if (!trimmed) {
      setNameError("Workspace name cannot be empty");
      return;
    }

    try {
      await duplicateWorkspace(workspace.name, trimmed);
      await showToast(Toast.Style.Success, "Workspace Duplicated", `Created "${trimmed}"`);
      onDuplicated();
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to duplicate workspace" });
    }
  }

  return (
    <Form
      navigationTitle={`Duplicate "${workspace.name}"`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Duplicate Workspace" icon={Icon.Duplicate} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="newName"
        title="New Name"
        defaultValue={`${workspace.name} Copy`}
        placeholder="Enter new workspace name"
        error={nameError}
        onChange={() => {
          if (nameError) setNameError(undefined);
        }}
      />
    </Form>
  );
}

export default function Command() {
  const {
    data: workspaces,
    isLoading,
    error,
    revalidate,
  } = usePromise(fetchWorkspaces, [], {
    failureToastOptions: { title: "Failed to fetch workspaces" },
  });

  async function handleOpen(workspace: BloomWorkspace, mode: OpenMode) {
    try {
      await openWorkspace(workspace.name, mode);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to open workspace" });
    }
  }

  async function handleRemove(workspace: BloomWorkspace) {
    const confirmed = await confirmAlert({
      title: `Remove "${workspace.name}"?`,
      message: "This will permanently delete the workspace from Bloom.",
      primaryAction: {
        title: "Remove",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      await removeWorkspace(workspace.name);
      await showToast(Toast.Style.Success, "Workspace Removed", workspace.name);
      revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to remove workspace" });
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search workspaces in Bloom...">
      {(workspaces ?? []).map((workspace, index) => (
        <List.Item
          key={`${workspace.name}-${index}`}
          icon={getLayoutIcon(workspace.layout)}
          title={workspace.name || "(untitled)"}
          actions={
            <ActionPanel>
              <ActionPanel.Section title="Open">
                <Action
                  title="Open Workspace"
                  icon={Icon.AppWindow}
                  onAction={() => handleOpen(workspace, "default")}
                />
                <Action
                  title="Open in New Window"
                  icon={Icon.Window}
                  shortcut={{ modifiers: ["cmd"], key: "n" }}
                  onAction={() => handleOpen(workspace, "new-window")}
                />
                <Action
                  title="Open in New Tab"
                  icon={Icon.PlusSquare}
                  shortcut={{ modifiers: ["cmd"], key: "t" }}
                  onAction={() => handleOpen(workspace, "new-tab")}
                />
              </ActionPanel.Section>
              <ActionPanel.Section title="Manage">
                <Action.Push
                  title="Duplicate Workspace"
                  icon={Icon.Duplicate}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  target={<DuplicateWorkspaceForm workspace={workspace} onDuplicated={revalidate} />}
                />
                <Action
                  title="Remove Workspace"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => handleRemove(workspace)}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={{ modifiers: ["cmd"], key: "r" }}
                  onAction={revalidate}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}

      {!isLoading && error && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load workspaces"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}

      {!isLoading && !error && (workspaces ?? []).length === 0 && (
        <List.EmptyView
          icon={Icon.AppWindowGrid2x2}
          title="No workspaces found"
          description="Make sure Bloom has workspaces and is scriptable."
        />
      )}
    </List>
  );
}
