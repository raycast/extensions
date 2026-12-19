import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";

export function LoadError({ title, error, retry }: { title: string; error: Error; retry: () => void }) {
  return (
    <List>
      <List.EmptyView
        icon={Icon.ExclamationMark}
        title={title}
        description={error.message}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retry} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}
