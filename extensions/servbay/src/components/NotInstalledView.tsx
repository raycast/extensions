import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { getServBayRoot } from "../lib/servbay";

export function ServBayNotInstalledView() {
  const root = getServBayRoot();
  return (
    <List>
      <List.EmptyView
        icon={Icon.Download}
        title="ServBay Is Not Installed"
        description={`Could not find ServBay at ${root}. Install ServBay for macOS or update the installation path in Extension Preferences.`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title="Download ServBay"
              url="https://www.servbay.com"
            />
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
