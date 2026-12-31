import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import ModelSettingsView from "./ModelSettingsView";
import ProfileSwitcher from "./ProfileSwitcher";

export default function ConfigurationView() {
  return (
    <List searchBarPlaceholder="Filter configuration...">
      <List.Section title="Configuration" subtitle="Connections, models and extension preferences">
        <List.Item
          icon={Icon.Person}
          title="Manage Profiles"
          subtitle="Add, edit, test or switch Odoo connection profiles"
          actions={
            <ActionPanel>
              <Action.Push title="Open Manage Profiles" icon={Icon.Person} target={<ProfileSwitcher />} />
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.Gear}
          title="Model Settings"
          subtitle="Choose which models Search Odoo searches and their order"
          actions={
            <ActionPanel>
              <Action.Push title="Open Model Settings" icon={Icon.Gear} target={<ModelSettingsView />} />
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.Gear}
          title="Extension Preferences"
          subtitle="API mode, result limit, localhost HTTP setting"
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
