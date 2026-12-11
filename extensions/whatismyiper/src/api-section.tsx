import { Action, ActionPanel, Icon, openExtensionPreferences } from "@raycast/api";
import { links } from "./api";

/** The way back to the site's API: a free key, and where to paste it. */
export function ApiSection() {
  return (
    <ActionPanel.Section>
      <Action.OpenInBrowser title="Get Free API Key" icon={Icon.Key} url={links.api} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}
