import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { startNewPrivateTabWithFeedback } from "../lib/private-tab-action";

export function PrivateTabQuickItem() {
  return (
    <List.Item
      id="quick-action:new-private-tab"
      icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
      title="New Private Tab"
      subtitle="Start an incognito / private tab in Search Browser"
      accessories={[{ tag: { value: "Incognito", color: Color.Purple } }]}
      actions={
        <ActionPanel>
          <Action
            title="New Private Tab"
            icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
            onAction={startNewPrivateTabWithFeedback}
          />
        </ActionPanel>
      }
    />
  );
}
