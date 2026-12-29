import { Action, ActionPanel, List, openExtensionPreferences } from "@raycast/api";

export default function ProfileError({ message }: { message: string }) {
  return (
    <List>
      <List.EmptyView
        title="Cannot Load Orion Profiles"
        description={message}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}
