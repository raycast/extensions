import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import type { RawControlPreferences } from "./preferences";

export function hasHost() {
  return Boolean(getPreferenceValues<RawControlPreferences>().host?.trim());
}

async function openDiscovery() {
  try {
    await launchCommand({ name: "discover", type: LaunchType.UserInitiated });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Discover",
      message: "Check that Discover is enabled or choose Enter Host Manually.",
    });
  }
}

export function ReceiverSetup() {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Speaker}
        title="Set Up Your Denon CEOL"
        description="Search your local network for a receiver or enter its IP address or hostname manually."
        actions={
          <ActionPanel>
            <Action
              title="Discover Receivers"
              icon={Icon.FullSignal}
              onAction={openDiscovery}
            />
            <Action
              title="Enter Host Manually"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
