import { Action, ActionPanel, closeMainWindow, Icon, List, showHUD, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  activateWindow,
  adjustWindowLayout,
  BLOOM_LAYOUTS,
  BloomLayoutId,
  BloomWindow,
  fetchWindows,
  getLayoutIcon,
} from "./lib/bloom";

export default function Command() {
  const {
    data: windows,
    isLoading,
    revalidate,
  } = usePromise(fetchWindows, [], {
    onError: async (error) => {
      await showToast(Toast.Style.Failure, "Failed to fetch windows", error.message);
    },
  });

  async function handleActivate(win: BloomWindow) {
    try {
      await activateWindow(win.windowIndex);
      await closeMainWindow();
    } catch (error) {
      await showToast(
        Toast.Style.Failure,
        "Error activating window",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  async function handleAdjustLayout(win: BloomWindow, layoutId: BloomLayoutId, layoutTitle: string) {
    try {
      await adjustWindowLayout(win.windowIndex, layoutId);
      await showHUD(`Layout changed to ${layoutTitle}`);
      revalidate();
    } catch (error) {
      await showToast(
        Toast.Style.Failure,
        "Error adjusting layout",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search windows in Bloom...">
      {(windows ?? []).map((win) => (
        <List.Item
          key={`${win.id}-${win.windowIndex}`}
          icon={Icon.Window}
          title={win.name || "(untitled)"}
          subtitle={win.rootPath}
          accessories={[
            { text: `${win.tabCount} ${win.tabCount === 1 ? "tab" : "tabs"}` },
            { tag: `${win.paneCount} ${win.paneCount === 1 ? "pane" : "panes"}` },
          ]}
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

      {!isLoading && (windows ?? []).length === 0 && (
        <List.EmptyView
          icon={Icon.Window}
          title="No windows found"
          description="Open a window in Bloom to see it here."
        />
      )}
    </List>
  );
}
