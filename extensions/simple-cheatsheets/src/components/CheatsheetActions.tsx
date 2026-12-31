import { Action, ActionPanel, Alert, Clipboard, Icon, Keyboard, confirmAlert } from "@raycast/api";
import type { Cheatsheet } from "../domain/types";
import { showFailure, showSuccess } from "./notifications";

export interface CheatsheetActionHandlers {
  onCreate: () => void;
  onEdit: (record: Cheatsheet) => void;
  onDuplicate: (record: Cheatsheet) => void;
  onExport: (record: Cheatsheet) => void;
  onDelete: (record: Cheatsheet) => Promise<void>;
}

interface CheatsheetActionsProps {
  record: Cheatsheet;
  handlers: CheatsheetActionHandlers;
  isDetail?: boolean;
  onOpen?: () => void;
}

export function CheatsheetActions({ record, handlers, isDetail = false, onOpen }: CheatsheetActionsProps) {
  async function copyMarkdown() {
    try {
      await Clipboard.copy(record.markdown);
      await showSuccess("Markdown copied", "The complete original text is on your clipboard.");
    } catch (error) {
      await showFailure("Could not copy Markdown", error);
    }
  }

  async function deleteCheatsheet() {
    const confirmed = await confirmAlert({
      icon: { source: Icon.Trash, tintColor: "red" },
      title: `Delete “${record.title}”?`,
      message: "This permanently deletes the cheatsheet from your library. It cannot be undone.",
      primaryAction: { title: "Delete Cheatsheet", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });

    if (!confirmed) {
      return;
    }

    try {
      await handlers.onDelete(record);
      await showSuccess("Cheatsheet deleted", `“${record.title}” was removed.`);
    } catch (error) {
      await showFailure("Could not delete cheatsheet", error);
    }
  }

  return (
    <ActionPanel>
      {!isDetail && onOpen && <Action title="Open" icon={Icon.Eye} onAction={onOpen} />}
      <Action title="Copy Markdown" icon={Icon.CopyClipboard} onAction={copyMarkdown} />
      <Action
        title="Edit"
        icon={Icon.Pencil}
        shortcut={Keyboard.Shortcut.Common.Edit}
        onAction={() => handlers.onEdit(record)}
      />
      <Action title="Export Markdown" icon={Icon.Download} onAction={() => handlers.onExport(record)} />
      <ActionPanel.Section>
        <Action
          title="Duplicate"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.Duplicate}
          onAction={() => handlers.onDuplicate(record)}
        />
        <Action
          title="Delete Cheatsheet"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={deleteCheatsheet}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Create Cheatsheet"
          icon={Icon.NewDocument}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={handlers.onCreate}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
