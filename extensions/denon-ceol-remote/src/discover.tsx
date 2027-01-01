import { usePromise } from "@raycast/utils";
import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { finishCommand } from "./lib/feedback";
import { discoverDenonDevices } from "./lib/discovery";
import { formatDiscoverySubtitle } from "./lib/discovery-view";

export default function Command() {
  const {
    data: items = [],
    isLoading: loading,
    error,
    revalidate,
  } = usePromise(discoverDenonDevices, [], {
    failureToastOptions: { title: "Could not discover Denon devices" },
  });

  function refresh() {
    if (!loading) void revalidate();
  }

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Filter devices"
      actions={
        <ActionPanel>
          <Action
            title="Refresh Discovery"
            shortcut={Keyboard.Shortcut.Common.Refresh}
            icon={Icon.ArrowClockwise}
            onAction={refresh}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={() => void openExtensionPreferences()}
          />
        </ActionPanel>
      }
    >
      {loading && !items.length && (
        <List.EmptyView icon={Icon.FullSignal} title="Looking for receivers…" />
      )}
      {error && !loading ? (
        <List.EmptyView
          title="Discovery failed"
          description={error.message}
          icon={Icon.ExclamationMark}
        />
      ) : null}
      {!error && items.length === 0 && !loading ? (
        <List.EmptyView
          title="No Denon devices found"
          description="Check that your Mac and receiver are on the same network. Press ⌘R to retry or ⌘K for preferences."
        />
      ) : null}
      {items.map((candidate) => (
        <List.Item
          key={`${candidate.source}:${candidate.host}:${candidate.name}`}
          icon={Icon.Speaker}
          title={candidate.name}
          subtitle={formatDiscoverySubtitle(candidate)}
          accessories={[{ text: candidate.host }]}
          actions={
            <ActionPanel>
              <Action
                title="Copy Address and Open Preferences"
                icon={Icon.Clipboard}
                onAction={async () => {
                  await Clipboard.copy(candidate.host);
                  await showToast({
                    style: Toast.Style.Success,
                    title: "Address copied",
                    message: candidate.host,
                  });
                  await openExtensionPreferences();
                }}
              />
              <Action
                title="Copy Address"
                icon={Icon.Clipboard}
                onAction={async () => {
                  await Clipboard.copy(candidate.host);
                  await finishCommand("Address copied");
                }}
              />
              <Action
                title="Refresh Discovery"
                shortcut={Keyboard.Shortcut.Common.Refresh}
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={() => void openExtensionPreferences()}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
