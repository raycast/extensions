import { Action, ActionPanel, Icon, launchCommand, LaunchType, List } from "@raycast/api";

/** Empty view for list commands when Signal isn't set up or the local store can't be read. */
export function BridgeErrorView({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const notSetUp = error.name === "NotSetUpError";
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning }}
      title={notSetUp ? "Signal is not set up" : "Signal error"}
      description={notSetUp ? "Link this Mac to your Signal account to get started." : error.message}
      actions={
        <ActionPanel>
          {notSetUp && (
            <Action
              title="Set up Signal"
              icon={Icon.Mobile}
              onAction={() => launchCommand({ name: "setup", type: LaunchType.UserInitiated })}
            />
          )}
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action
            title="Manage Account"
            icon={Icon.Gear}
            onAction={() => launchCommand({ name: "settings", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    />
  );
}
