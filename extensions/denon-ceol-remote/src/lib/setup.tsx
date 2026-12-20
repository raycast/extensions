import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import type { RawControlPreferences } from "./preferences";

export function hasHost() {
  return Boolean(getPreferenceValues<RawControlPreferences>().host?.trim());
}

export function ReceiverSetup() {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Speaker}
        title="Set Up Your Denon CEOL"
        description="Enter the receiver’s IP address or hostname in Host. Run Discover if you don’t know it."
        actions={
          <ActionPanel>
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
