import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { TsmError } from "../api/client";
import { errorHint, errorTitle, openAutomationSettings, openInApp } from "../lib/tsm";

/** List empty view for a failed load, with the action that fixes it. */
export function ErrorEmptyView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const kind = error instanceof TsmError ? error.kind : "http";
  const icon = kind === "plan" ? Icon.Lock : kind === "starting" ? Icon.Clock : Icon.Plug;
  return (
    <List.EmptyView
      icon={icon}
      title={errorTitle(error)}
      description={errorHint(error)}
      actions={
        <ActionPanel>
          {(kind === "not-running" || kind === "disabled" || kind === "connection-file") && (
            <Action title="Open TimesheetMe" icon={Icon.AppWindow} onAction={openAutomationSettings} />
          )}
          {kind === "plan" && (
            <Action title="See Plans" icon={Icon.Star} onAction={() => openInApp("settings/license")} />
          )}
          {onRetry && (
            <Action
              title="Try Again"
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
