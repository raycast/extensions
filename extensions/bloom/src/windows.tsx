import { Action, ActionPanel, closeMainWindow, Icon, List, showHUD } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  activateWindow,
  adjustWindowLayout,
  BLOOM_LAYOUTS,
  BloomLayoutId,
  BloomWindow,
  fetchWindows,
  getLayoutIcon,
  getPaneCountIcon,
} from "./lib/bloom";

export default function Command() {
  const {
    data: windows,
    isLoading,
    error,
    revalidate,
  } = usePromise(fetchWindows, [], {
    failureToastOptions: { title: "Failed to fetch windows" },
  });

  async function handleActivate(win: BloomWindow) {
    try {
      await activateWindow(win.id);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Error activating window" });
    }
  }

  async function handleAdjustLayout(win: BloomWindow, layoutId: BloomLayoutId, layoutTitle: string) {
    try {
      await adjustWindowLayout(win.id, layoutId);
      await showHUD(`Layout changed to ${layoutTitle}`);
    } catch (err) {
      await showFailureToast(err, { title: "Error adjusting layout" });
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search windows in Bloom...">
      {(windows ?? []).map((win) => (
        <List.Item
          key={`${win.id}-${win.windowIndex}`}
          icon={win.layout ? getLayoutIcon(win.layout) : getPaneCountIcon(win.paneCount)}
          title={win.name || "(untitled)"}
          subtitle={win.rootPath}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action title="Activate Window" icon={Icon.Window} onAction={() => handleActivate(win)} />
                <ActionPanel.Submenu
                  title="Adjust Layout"
                  icon={Icon.AppWindowGrid2x2}
                  shortcut={{ modifiers: ["cmd"], key: "l" }}
                >
                  {BLOOM_LAYOUTS.map((layout) => (
                    <Action
                      key={layout.id}
                      icon={getLayoutIcon(layout.id)}
                      title={`${layout.title} (${layout.sectionCount})`}
                      onAction={() => handleAdjustLayout(win, layout.id, layout.title)}
                    />
                  ))}
                </ActionPanel.Submenu>
              </ActionPanel.Section>
              {win.rootPath && (
                <ActionPanel.Section title="Directory">
                  <Action.CopyToClipboard
                    title="Copy Directory Path"
                    content={win.rootPath}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                  />
                  <Action.ShowInFinder path={win.rootPath} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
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

      {!isLoading && error && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load windows"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}

      {!isLoading && !error && (windows ?? []).length === 0 && (
        <List.EmptyView
          icon={Icon.Window}
          title="No windows found"
          description="Open a window in Bloom to see it here."
        />
      )}
    </List>
  );
}
