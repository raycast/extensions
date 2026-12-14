import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { BufferTooSmallError, errorMessage, isSetupError } from "../lib/cli-errors";
import { DoctorView } from "../doctor";
import { getErrorDetails } from "../lib/errors";

type ErrorEmptyViewProps = {
  error: unknown;
  fallbackTitle?: string;
  onRetry?: () => void;
};

export default function ErrorEmptyView({ error, fallbackTitle, onRetry }: ErrorEmptyViewProps) {
  const { title, description } = getErrorDetails(error, fallbackTitle);
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          {isSetupError(error) && (
            <Action.Push title="Run Doctor" icon={Icon.Heartbeat} target={<DoctorView />} onPop={onRetry} />
          )}
          {error instanceof BufferTooSmallError && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {onRetry && (
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRetry}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Error"
            content={errorMessage(error)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}
