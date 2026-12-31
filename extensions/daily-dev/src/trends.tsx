import { Action, ActionPanel, Detail, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API_BASE, authHeaders, errorMessage, parseResponse, Trends } from "./lib/api";
import { withDailyDevAuth } from "./lib/auth";

function Command() {
  const { data, isLoading, error, revalidate } = useFetch(`${API_BASE}/trends/`, {
    headers: authHeaders(),
    parseResponse: parseResponse<{ data: Trends }>,
  });
  const markdown = data?.data.markdown ?? "";
  const failed = Boolean(error) && !isLoading && !markdown;

  return (
    <Detail
      isLoading={isLoading}
      markdown={failed ? `## Could not load the developer trends\n\n${error ? errorMessage(error) : ""}` : markdown}
      actions={
        <ActionPanel>
          {failed ? (
            <>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </>
          ) : (
            <>
              {/* eslint-disable-next-line @raycast/prefer-title-case -- "daily.dev" is the brand's canonical lowercase spelling */}
              <Action.OpenInBrowser title="Open daily.dev" icon={Icon.Globe} url="https://app.daily.dev" />
              {markdown && <Action.CopyToClipboard title="Copy Markdown" content={markdown} />}
            </>
          )}
        </ActionPanel>
      }
    />
  );
}

export default withDailyDevAuth(Command);
