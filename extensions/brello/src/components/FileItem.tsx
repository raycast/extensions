import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { ReactNode } from "react";
import { size, tidyPath, when } from "../lib/brello";
import { FileRow } from "../lib/helper";

/** One file as Brello found it: its icon, size and date, and ways to open it. Nothing here moves or deletes it. */
export function FileItem({
  file,
  extraActions,
  subtitle,
}: {
  file: FileRow;
  extraActions?: ReactNode;
  subtitle?: string;
}) {
  const date = when(file.date);
  return (
    <List.Item
      id={file.path}
      title={file.name}
      subtitle={subtitle ?? tidyPath(file.path.slice(0, file.path.length - file.name.length - 1))}
      icon={{ fileIcon: file.path }}
      quickLook={{ path: file.path, name: file.name }}
      keywords={file.kind ? [file.kind] : undefined}
      accessories={[
        // A folder (Brello gives no kind and no size for one) shows no size.
        ...(file.bytes > 0 || file.kind ? [{ text: size(file.bytes) }] : []),
        ...(date ? [{ text: date, tooltip: file.date }] : []),
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Open title="Open" target={file.path} />
            <Action.ShowInFinder path={file.path} />
            <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
            <Action.OpenWith path={file.path} shortcut={Keyboard.Shortcut.Common.OpenWith} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy File"
              content={{ file: file.path }}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard
              title="Copy Path"
              content={file.path}
              icon={Icon.Link}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
          </ActionPanel.Section>
          {extraActions}
        </ActionPanel>
      }
    />
  );
}
