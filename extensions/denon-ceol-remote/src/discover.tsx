import { showFailureToast, usePromise } from "@raycast/utils";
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
import { discoverDenonDevices } from "./lib/discovery";
import { formatDiscoverySubtitle } from "./lib/discovery-view";

export default function Command() {
  const {
    data: items = [],
    isLoading: loading,
    error,
    revalidate,
  } = usePromise(discoverDenonDevices, [], {
    async onError(error) {
      await showFailureToast(error, {
        title: "Could not discover Denon devices",
      });
    },
  });

  function refresh() {
    if (!loading) void revalidate();
  }

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search discovered Denon devices"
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
        <List.EmptyView
          icon={Icon.FullSignal}
          title="Looking for receivers…"
          description="Checking your local network"
        />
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
          description="Check that both devices are on the same network. Press ⌘R to retry or use ⌘K to enter the host manually."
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
                title="Copy Host and Open Preferences"
                icon={Icon.Clipboard}
                onAction={async () => {
                  await Clipboard.copy(candidate.host);
                  await showToast({
                    style: Toast.Style.Success,
                    title: "Copied Denon address",
                    message: candidate.host,
                  });
                  await openExtensionPreferences();
                }}
              />
              <Action
                title="Copy Host"
                icon={Icon.Clipboard}
                onAction={async () => {
                  await Clipboard.copy(candidate.host);
                  await showToast({
                    style: Toast.Style.Success,
                    title: "Copied Denon address",
                    message: candidate.host,
                  });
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
