import { Action, Clipboard, Icon, Keyboard, showToast, Toast } from "@raycast/api";

/** Copies `content` and names what was copied in a toast, so Raycast stays open (the menu bar uses a HUD). */
export function CopyAction(p: {
  title: string;
  content: string;
  copied: string;
  shortcut?: Keyboard.Shortcut;
  icon?: Icon;
}) {
  return (
    <Action
      title={p.title}
      icon={p.icon ?? Icon.Clipboard}
      shortcut={p.shortcut}
      onAction={async () => {
        await Clipboard.copy(p.content);
        await showToast({ style: Toast.Style.Success, title: p.copied });
      }}
    />
  );
}
