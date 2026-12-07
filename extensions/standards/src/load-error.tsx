import { Action, ActionPanel, List, openExtensionPreferences } from "@raycast/api";
import { describeError } from "./errors";
import { glyph } from "./icons";

/** Shown in place of the empty state when a request failed. */
export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <List.EmptyView
      icon={glyph("box")}
      title="Could not reach Standards"
      description={describeError(error).message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={glyph("refresh")} onAction={retry} />
          <Action title="Open Extension Preferences" icon={glyph("settings")} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
