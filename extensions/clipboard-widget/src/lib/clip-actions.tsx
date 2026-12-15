import { Action, ActionPanel, Clipboard, Icon } from "@raycast/api";
import type { ClipboardClip } from "./clipboard-history";

export function ClipActionPanel({ clip, onRefresh }: { clip: ClipboardClip; onRefresh?: () => void }) {
  return (
    <ActionPanel>
      <Action
        title="Paste"
        icon={Icon.Clipboard}
        onAction={async () => {
          // Same as Clipboard History: paste into the app behind Raycast and close the window.
          await Clipboard.paste(clip.copyValue, { closeMainWindow: true });
        }}
      />
      <Action
        title="Copy to Clipboard"
        icon={Icon.CopyClipboard}
        shortcut={{ modifiers: ["cmd"], key: "c" }}
        onAction={async () => {
          // CopyToClipboard shows a HUD after the action has already finished,
          // which throws in a widget and kills the refresh.
          await Clipboard.copy(clip.copyValue);
        }}
      />
      {onRefresh ? <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} /> : null}
    </ActionPanel>
  );
}
