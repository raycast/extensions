import { Action, ActionPanel, Icon, Keyboard, showInFinder } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ReactNode } from "react";
import { editorName, openInEditor } from "@/lib/handoff";
import { fileManagerName } from "@/lib/platform";
import type { SessionInfo } from "@/lib/sessions";

interface Props {
  session: SessionInfo;
  onRefresh: () => void;
  /** Shown first, such as a widget's way into the full list. */
  primary?: ReactNode;
}

/** Actions for a session a live Unharnessed process outside Raycast holds: it can be looked at, not stopped. */
export function ElsewhereActions({ session, onRefresh, primary }: Props) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary}
        {session.cwd && (
          <Action
            title={`Open Project in ${editorName()}`}
            icon={Icon.Code}
            onAction={() => openInEditor(session.cwd).catch((error) => showFailureToast(error))}
          />
        )}
        <Action
          title={`Show Session File in ${fileManagerName}`}
          icon={Icon.Finder}
          onAction={() => showInFinder(session.file).catch((error) => showFailureToast(error))}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy Session ID" content={session.id} shortcut={Keyboard.Shortcut.Common.Copy} />
        {session.cwd && <Action.CopyToClipboard title="Copy Project Path" content={session.cwd} />}
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
