import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";

/** Retry plus a shortcut to the preferences, for any failed load. */
export function ErrorActions({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  );
}

/** Empty view for a list whose data failed to load, with a way to recover. */
export function ListErrorView({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <ErrorActions onRetry={onRetry} />
        </ActionPanel>
      }
    />
  );
}

/** A row reporting that part of a list failed while the rest loaded. */
export function ListErrorItem({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) {
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title={title}
      subtitle={error.message}
      actions={
        <ActionPanel>
          <ErrorActions onRetry={onRetry} />
        </ActionPanel>
      }
    />
  );
}
