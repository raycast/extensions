import { Action, ActionPanel, Detail, Icon, useNavigation } from "@raycast/api";
import { ShortcutHelpEntry, buildShortcutHelpMarkdown } from "./shortcuts";

export interface ShortcutHelpViewProps {
  screenTitle: string;
  shiftRMeaning: string;
  entries: readonly ShortcutHelpEntry[];
  disabledReasons?: readonly string[];
}

export function ShortcutHelpView({ screenTitle, shiftRMeaning, entries, disabledReasons = [] }: ShortcutHelpViewProps) {
  const { pop } = useNavigation();
  const markdown = buildShortcutHelpMarkdown(screenTitle, entries, shiftRMeaning, disabledReasons);

  return (
    <Detail
      navigationTitle={`Shortcut Help · ${screenTitle}`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action title="Close Help" icon={Icon.XMarkCircle} onAction={pop} />
        </ActionPanel>
      }
    />
  );
}
