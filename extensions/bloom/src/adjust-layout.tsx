import { Action, ActionPanel, closeMainWindow, Icon, List, showHUD, showToast, Toast } from "@raycast/api";
import { adjustWindowLayout, BLOOM_LAYOUTS, BloomLayoutInfo, getLayoutIcon } from "./lib/bloom";

export default function Command() {
  async function handleSelect(layout: BloomLayoutInfo) {
    try {
      await adjustWindowLayout(1, layout.id);
      await closeMainWindow();
      await showHUD(`Bloom layout: ${layout.title}`);
    } catch (error) {
      await showToast(
        Toast.Style.Failure,
        "Failed to adjust layout",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return (
    <List searchBarPlaceholder="Search Bloom window layouts...">
      {BLOOM_LAYOUTS.map((layout) => (
        <List.Item
          key={layout.id}
          icon={getLayoutIcon(layout.id)}
          title={layout.title}
          subtitle={layout.description}
          keywords={layout.keywords}
          accessories={[{ tag: `${layout.sectionCount} ${layout.sectionCount === 1 ? "pane" : "panes"}` }]}
          actions={
            <ActionPanel>
              <Action
                title="Apply Layout to Frontmost Window"
                icon={Icon.CheckCircle}
                onAction={() => handleSelect(layout)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
