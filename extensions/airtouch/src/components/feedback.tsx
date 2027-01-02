import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { errorMessage } from "../lib/actions";

interface StateErrorViewProps {
  error: Error;
  onRetry: () => void | Promise<void>;
}

export function StateErrorView({ error, onRetry }: StateErrorViewProps) {
  const message = errorMessage(error);
  return (
    <Detail
      markdown={[
        "## Could not reach the AirTouch console",
        "",
        message,
        "",
        "Check the **Console IP Address** and **Console Port** in the extension preferences, and make sure this computer is on the same network as the AirTouch console.",
      ].join("\n")}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
          <Action.CopyToClipboard
            title="Copy Error"
            icon={Icon.CopyClipboard}
            content={message}
          />
        </ActionPanel>
      }
    />
  );
}

interface RefreshErrorItemProps {
  error: Error;
  onRetry: () => void | Promise<void>;
}

export function RefreshErrorItem({ error, onRetry }: RefreshErrorItemProps) {
  return (
    <List.Item
      title="Last refresh failed — showing cached state"
      subtitle={errorMessage(error)}
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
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
