import { Action, ActionPanel, closeMainWindow, Icon, Keyboard, List } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo } from "react";
import { getAvailableProviders } from "./lib/new-meeting";
import { openConferenceUrl } from "./lib/open";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(() => getPrefs(), []);
  const providers = getAvailableProviders(prefs.conferenceDomains);
  return (
    <List searchBarPlaceholder="Filter conference services">
      {providers.map((provider) => (
        <List.Item
          key={provider.id}
          title={provider.title}
          subtitle={provider.domain}
          icon={Icon.Video}
          actions={
            <ActionPanel>
              <Action
                title="Create Conference"
                icon={Icon.Plus}
                onAction={async () => {
                  try {
                    await openConferenceUrl(provider.newMeetingUrl, prefs);
                    await closeMainWindow({ clearRootSearch: true });
                  } catch (error) {
                    await showFailureToast(error, { title: `Failed to create ${provider.title} conference` });
                  }
                }}
              />
              <Action.CopyToClipboard
                title="Copy New Conference URL"
                content={provider.newMeetingUrl}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
