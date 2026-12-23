import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { describeSearchError, getErrorDetail, GoogleBooksError } from "../utils/api";
import { openSettings } from "../utils/settings";

export const GOOGLE_CLOUD_CREDENTIALS_URL = "https://console.cloud.google.com/apis/credentials";

interface SearchState {
  searchText: string;
  isLoading: boolean;
  error?: Error;
  onRetry: () => void;
}

export function getEmptyViewProps({ searchText, isLoading, error, onRetry }: SearchState): List.EmptyView.Props {
  const query = searchText.trim();

  if (!query) {
    return { icon: Icon.Book, title: "Search Google Books", description: "Type a query to find books" };
  }
  if (isLoading) {
    return { icon: Icon.MagnifyingGlass, title: "Searching Google Books…", description: `Looking for “${query}”` };
  }
  if (error) {
    const kind = error instanceof GoogleBooksError ? error.kind : "unknown";
    const { title, message } = describeSearchError(error);
    return {
      icon: kind === "unknown" ? Icon.Warning : Icon.Key,
      title,
      description: message,
      actions: (
        <ActionPanel>
          {kind !== "unknown" && (
            <ActionPanel.Section>
              <Action icon={Icon.Gear} title="Open Extension Settings" onAction={openSettings} />
              <Action.OpenInBrowser icon={Icon.Key} title="Get a Free API Key" url={GOOGLE_CLOUD_CREDENTIALS_URL} />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            <Action
              icon={Icon.ArrowClockwise}
              title="Try Again"
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRetry}
            />
            <Action.CopyToClipboard
              title="Copy Error"
              shortcut={Keyboard.Shortcut.Common.Copy}
              content={getErrorDetail(error)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      ),
    };
  }
  return { icon: Icon.Book, title: "No Books Found", description: "Try different keywords or another category" };
}
