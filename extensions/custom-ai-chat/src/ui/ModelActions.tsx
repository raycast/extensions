import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";

interface ModelActionsProps {
  onEdit: () => void;
  onAdd: () => void;
  onDelete: () => void;
  onTest: () => void;
  onTestAll: () => void;
  onRename: () => void;
  onAskAI: () => void;
}

/** Action panel for a model row in Manage Models. */
export function ModelActions({ onEdit, onAdd, onDelete, onTest, onTestAll, onRename, onAskAI }: ModelActionsProps) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action title="Edit Model" icon={Icon.Pencil} onAction={onEdit} />
        <Action title="Add Model" icon={Icon.Plus} shortcut={Keyboard.Shortcut.Common.New} onAction={onAdd} />
        <Action
          title="Delete Model"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={onDelete}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Test Connection"
          icon={Icon.Globe}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={onTest}
        />
        <Action
          title="Test All Connections"
          icon={Icon.Globe}
          shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
          onAction={onTestAll}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Rename Groups"
          icon={Icon.Folder}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={onRename}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action title="Ask AI" icon={Icon.Message} shortcut={{ modifiers: ["opt"], key: "a" }} onAction={onAskAI} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
