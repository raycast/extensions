import { Action, ActionPanel, Icon } from "@raycast/api";

export const PHONE_APP_URL = "https://thoughtsleft.com";
export const SYNC_REQUEST_URL =
  "mailto:feedback@thoughtsleft.com?subject=" +
  encodeURIComponent("Raycast: sync with my phone") +
  "&body=" +
  encodeURIComponent(
    "I'd like my Raycast thoughts to sync with Thoughts Left on my phone.\n\nMy phone: iPhone / Android\n",
  );

export function ThoughtsLeftActions() {
  return (
    <ActionPanel.Section title="Thoughts Left">
      <Action.OpenInBrowser title="Get the Phone App" icon={Icon.Mobile} url={PHONE_APP_URL} />
      <Action.OpenInBrowser title="Ask for Phone Sync" icon={Icon.Envelope} url={SYNC_REQUEST_URL} />
    </ActionPanel.Section>
  );
}
