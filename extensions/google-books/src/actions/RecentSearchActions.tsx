import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard } from "@raycast/api";

export function RecentSearchActions({
  query,
  onSearch,
  onRemove,
  onClear,
}: {
  query: string;
  onSearch: () => void;
  onRemove: () => void;
  onClear: () => void;
}) {
  return (
    <ActionPanel>
      <Action title="Search" icon={Icon.MagnifyingGlass} onAction={onSearch} />
      {/* Second, so that ⌘↵ removes nothing. */}
      <Action.CopyToClipboard title="Copy Search Text" shortcut={Keyboard.Shortcut.Common.Copy} content={query} />
      <Action
        title="Remove Recent Search"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={Keyboard.Shortcut.Common.Remove}
        onAction={onRemove}
      />
      <Action
        title="Clear Recent Searches"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={Keyboard.Shortcut.Common.RemoveAll}
        onAction={async () => {
          const confirmed = await confirmAlert({
            title: "Clear Recent Searches?",
            message: "This removes every recent search.",
            primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
          });
          if (confirmed) onClear();
        }}
      />
    </ActionPanel>
  );
}
