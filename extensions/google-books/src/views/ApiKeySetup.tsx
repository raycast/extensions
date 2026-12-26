import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { openSettings } from "../utils/settings";
import { GOOGLE_CLOUD_CREDENTIALS_URL } from "./searchEmptyView";

// HELP.md isn't readable at runtime, so keep these steps the same as the ones there.
const MARKDOWN = `### Add Your Google Books API Key

Google Books needs an API key to search. The key is free.

1. [Enable the Books API](https://console.cloud.google.com/apis/library/books.googleapis.com) for a Google Cloud project. If you don't have a project, the console asks you to create one.
2. Open [Credentials](${GOOGLE_CLOUD_CREDENTIALS_URL}) for the same project.
3. Choose **Create credentials → API key**. If the console asks you to restrict the key, choose **Books API**.
4. Open the extension settings and paste the key into the **Google Books API Key** field.
5. Open **Search Books** again.
`;

export function ApiKeySetup({ navigationTitle }: { navigationTitle?: string }) {
  return (
    <Detail
      navigationTitle={navigationTitle}
      markdown={MARKDOWN}
      actions={
        <ActionPanel>
          <Action icon={Icon.Gear} title="Open Extension Settings" onAction={openSettings} />
          <Action.OpenInBrowser icon={Icon.Key} title="Get a Free API Key" url={GOOGLE_CLOUD_CREDENTIALS_URL} />
        </ActionPanel>
      }
    />
  );
}
