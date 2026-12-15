import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { API_KEYS_URL } from "../lib/api";

interface Props {
  /** Set when the saved key was refused, e.g. it expired or lacks a scope. */
  reason?: string;
}

/**
 * Shown when the saved key is empty or the API refused it. A missing key normally
 * never gets here, because the required preference makes Raycast show its setup form.
 */
export function ApiKeyRequired({ reason }: Props) {
  const steps =
    "Press Enter to create a key in PerspecTask, then use Enter API Key to paste it into the API Key field.";
  return (
    <List searchBarPlaceholder="Add your PerspecTask API key">
      <List.EmptyView
        icon="connect-icon.png"
        title={reason ? "PerspecTask refused the API key" : "Add your PerspecTask API key"}
        description={reason ? `${reason}\n\n${steps}` : steps}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Get API Key" icon={Icon.Globe} url={API_KEYS_URL} />
            <Action
              title="Enter API Key"
              icon={Icon.Key}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
