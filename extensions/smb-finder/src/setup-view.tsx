import { Action, ActionPanel, Detail, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";

import { SetupIssue, setupMarkdown } from "./lib";

export function SetupView({ issue, onRetry }: { issue: SetupIssue; onRetry?: () => void }) {
  return (
    <Detail
      markdown={setupMarkdown(issue, onRetry !== undefined)}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          {onRetry && (
            <Action
              title="Check Connection"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRetry}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
