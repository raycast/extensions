import { useMemo } from "react";
import { Action, ActionPanel, closeMainWindow, Form, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { activatePane, BloomPane, fetchPanes, openDirectory, OpenMode, setPaneDirectory } from "./lib/bloom";

function NavigatePaneForm({ pane, onNavigated }: { pane: BloomPane; onNavigated: () => void }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { folder: string[] }) {
    const target = values.folder?.[0];
    if (!target) {
      await showToast(Toast.Style.Failure, "Select a folder");
      return;
    }

    try {
      await setPaneDirectory(pane.windowIndex, pane.paneIndex, target);
      await showToast(Toast.Style.Success, "Pane Navigated", target);
      onNavigated();
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to navigate pane" });
    }
  }

  return (
    <Form
      navigationTitle={`Navigate Pane ${pane.paneIndex}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Navigate Pane" icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folder"
        title="Target Folder"
        allowMultipleSelection={false}
        canChooseDirectories={true}
        canChooseFiles={false}
        defaultValue={pane.path ? [pane.path] : []}
      />
    </Form>
  );
}

export default function Command() {
  const {
    data: panes,
    isLoading,
    error,
    revalidate,
  } = usePromise(fetchPanes, [], {
    failureToastOptions: { title: "Failed to fetch directories" },
  });

  const groupedByWindow = useMemo(() => {
    const groups = new Map<string, { title: string; panes: BloomPane[] }>();
    for (const pane of panes ?? []) {
      const key = `${pane.windowId}-${pane.windowIndex}`;
      const existing = groups.get(key);
      if (existing) {
        existing.panes.push(pane);
      } else {
        groups.set(key, {
          title: pane.windowName || `Window ${pane.windowIndex}`,
          panes: [pane],
        });
      }
    }
    return Array.from(groups.entries());
  }, [panes]);

  async function handleActivate(pane: BloomPane) {
    try {
      await activatePane(pane.windowIndex, pane.paneIndex);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Error activating pane" });
    }
  }

  async function handleOpenDirectory(dirPath: string, mode: OpenMode) {
    try {
      await openDirectory(dirPath, mode);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Error opening directory" });
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search opened directories in Bloom...">
      {groupedByWindow.map(([groupKey, group]) => (
        <List.Section
          key={groupKey}
          title={group.title}
          subtitle={`${group.panes.length} ${group.panes.length === 1 ? "pane" : "panes"}`}
        >
          {group.panes.map((pane) => (
            <List.Item
              key={`${pane.windowId}-${pane.windowIndex}-${pane.paneIndex}`}
              icon={pane.path ? { fileIcon: pane.path } : Icon.Folder}
              title={pane.name || "(untitled)"}
              subtitle={pane.path}
              accessories={[{ text: `Pane ${pane.paneIndex}` }]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Pane">
                    <Action
                      title="Activate Pane"
                      icon={Icon.AppWindowSidebarLeft}
                      onAction={() => handleActivate(pane)}
                    />
                    <Action.Push
                      title="Navigate Pane to Folder"
                      icon={Icon.ArrowRight}
                      shortcut={{ modifiers: ["cmd"], key: "g" }}
                      target={<NavigatePaneForm pane={pane} onNavigated={revalidate} />}
                    />
                  </ActionPanel.Section>
                  {pane.path && (
                    <ActionPanel.Section title="Directory">
                      <Action.CopyToClipboard
                        title="Copy Path"
                        content={pane.path}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                      />
                      <Action.ShowInFinder path={pane.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                      <Action
                        title="Open in New Window"
                        icon={Icon.Window}
                        shortcut={{ modifiers: ["cmd"], key: "n" }}
                        onAction={() => handleOpenDirectory(pane.path, "new-window")}
                      />
                      <Action
                        title="Open in New Tab"
                        icon={Icon.PlusSquare}
                        shortcut={{ modifiers: ["cmd"], key: "t" }}
                        onAction={() => handleOpenDirectory(pane.path, "new-tab")}
                      />
                    </ActionPanel.Section>
                  )}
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
        </List.Section>
      ))}

      {!isLoading && error && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load directories"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}

      {!isLoading && !error && (panes ?? []).length === 0 && (
        <List.EmptyView
          icon={Icon.Folder}
          title="No opened directories found"
          description="Open a window in Bloom to list its panes and directories."
        />
      )}
    </List>
  );
}
