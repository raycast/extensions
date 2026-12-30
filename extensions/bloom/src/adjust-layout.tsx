import { Action, ActionPanel, closeMainWindow, Icon, List, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { adjustFrontmostWindowLayout, BLOOM_LAYOUTS, BloomLayoutInfo, getLayoutIcon } from "./lib/bloom";

export default function Command() {
  async function handleSelect(layout: BloomLayoutInfo) {
    try {
      await adjustFrontmostWindowLayout(layout.id);
      await closeMainWindow();
      await showHUD(`Bloom layout: ${layout.title}`);
    } catch (error) {
      await showFailureToast(error, { title: "Failed to adjust layout" });
    }
  }

  return (
    <List searchBarPlaceholder="Search Bloom window layouts...">
      {BLOOM_LAYOUTS.map((layout) => (
        <List.Item
          key={layout.id}
          icon={getLayoutIcon(layout.id)}
          title={layout.title}
          keywords={layout.keywords}
          accessories={[{ text: `${layout.sectionCount} ${layout.sectionCount === 1 ? "pane" : "panes"}` }]}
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
