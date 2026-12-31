import { Action, ActionPanel, Icon, openExtensionPreferences } from "@raycast/api";
import { Business } from "../lib/api";
import { businessLabel } from "../lib/format";
import { SHORTCUTS } from "../lib/shortcuts";

/** "Change Business…" submenu, shown only when the API key reaches more than one business. */
export function ChangeBusinessSubmenu(props: {
  businesses: Business[];
  current?: Business;
  onChange: (uuid: string) => void;
}) {
  if (props.businesses.length < 2) {
    return null;
  }
  return (
    <ActionPanel.Submenu title="Change Business…" icon={Icon.Building} shortcut={SHORTCUTS.changeBusiness}>
      {props.businesses.map((business) => (
        <Action
          key={business.uuid}
          title={businessLabel(business)}
          icon={business.uuid === props.current?.uuid ? Icon.CheckCircle : Icon.Circle}
          onAction={() => props.onChange(business.uuid)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

export function PreferencesAction() {
  return <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;
}
