import { Action, ActionPanel, Clipboard, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { repositorySearchUrl } from "@/lib/github";
import { octicon } from "@/lib/icons";
import { hasAnyQualifier, stripQualifiers } from "@/lib/search-query";
import type { SearchFailure } from "@/hooks/useRepositories";
import { FilterActions, type OwnerChoices } from "@/components/filter-actions";

interface SearchEmptyViewProps {
  searchText: string;
  effectiveQuery: string;
  defaultsQuery: string;
  query: string;
  isLoading: boolean;
  failure?: SearchFailure;
  baseUrl?: string;
  onSearchTextChange: (text: string) => void;
  onRetry: () => void;
  owners: OwnerChoices;
}

const FAILURE_COPY = {
  unauthorized: {
    icon: { source: Icon.Lock, tintColor: Color.Red },
    title: "GitHub Rejected Your Credentials",
    description: "Check the access token in the extension preferences, then try again.",
  },
  "rate-limited": {
    icon: { source: Icon.Clock, tintColor: Color.Orange },
    title: "GitHub Rate Limit Reached",
    description: "Wait a minute and try again, or run this search on GitHub.",
  },
  other: {
    icon: { source: Icon.Warning, tintColor: Color.Red },
    title: "Search Failed",
    description: "GitHub couldn't be reached. Try again, or run this search on GitHub.",
  },
};

// Raycast shows its generic "No Results" whenever a List has no items, including mid-search.
export function SearchEmptyView(props: SearchEmptyViewProps) {
  const filters = (
    <FilterActions
      searchText={props.searchText}
      effectiveQuery={props.effectiveQuery}
      defaultsQuery={props.defaultsQuery}
      onSearchTextChange={props.onSearchTextChange}
      owners={props.owners}
    />
  );
  // No URL when the Base URL preference is malformed; the failure view still offers Preferences.
  const searchUrl = props.query ? repositorySearchUrl(props.query, props.baseUrl) : undefined;
  const openOnGitHub = searchUrl ? (
    <Action.OpenInBrowser title="Search on GitHub" icon={octicon("mark-github")} url={searchUrl} />
  ) : null;

  if (!props.searchText.trim()) {
    return (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Search GitHub Repositories"
        description="Type a repository name, owner or keyword, or pick a filter from the Actions panel."
        actions={<ActionPanel>{filters}</ActionPanel>}
      />
    );
  }

  const freeText = stripQualifiers(props.searchText);

  if (props.isLoading) {
    return (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Searching GitHub…"
        description={
          freeText ? `Looking for repositories matching "${freeText}".` : "Looking for matching repositories."
        }
      />
    );
  }

  if (props.failure) {
    const { kind, message } = props.failure;
    const preferences = (
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    );
    const retry = (
      <Action
        title="Try Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={props.onRetry}
      />
    );
    return (
      <List.EmptyView
        {...FAILURE_COPY[kind]}
        actions={
          <ActionPanel>
            {kind === "unauthorized" ? preferences : retry}
            {openOnGitHub}
            {kind === "unauthorized" ? retry : preferences}
            <Action
              title="Copy Error"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => Clipboard.copy(message)}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List.EmptyView
      icon={Icon.MagnifyingGlass}
      title="No Repositories Found"
      description={
        !freeText
          ? "No repositories match these filters."
          : hasAnyQualifier(props.searchText)
            ? `No repositories match "${freeText}" with these filters.`
            : `No repositories match "${freeText}".`
      }
      actions={
        <ActionPanel>
          {openOnGitHub}
          {filters}
        </ActionPanel>
      }
    />
  );
}
