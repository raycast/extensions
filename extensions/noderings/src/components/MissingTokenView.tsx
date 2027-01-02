import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { CONSOLE_BASE_URL } from "../api/client";

interface MissingTokenViewProps {
  featureName: string;
}

export function MissingTokenView({ featureName }: MissingTokenViewProps) {
  return (
    <List.EmptyView
      icon={Icon.Key}
      title="NodeRings API Token Required"
      description={`Add your NodeRings API Token in Extension Preferences to ${featureName}.`}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action.OpenInBrowser title="Open NodeRings" url={CONSOLE_BASE_URL} />
        </ActionPanel>
      }
    />
  );
}
