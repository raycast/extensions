import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { errorMessage } from "./rerout";

interface LoadErrorProps {
  title: string;
  error: Error;
  onRetry: () => void;
}

/** Shown in place of an empty list when its data could not be loaded. */
export function LoadError({ title, error, onRetry }: LoadErrorProps) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={errorMessage(error)}
      actions={
        <ActionPanel>
          <Action
            title="Retry"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
