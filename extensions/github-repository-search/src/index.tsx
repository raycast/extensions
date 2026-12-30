import { useEffect, useMemo, useRef, useState } from "react";
import { type Options, useDebounce } from "use-debounce";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Detail,
  Icon,
  Keyboard,
  type LaunchProps,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
  useNavigation,
} from "@raycast/api";
import { OAuthService, getAccessToken, useCachedState, withAccessToken } from "@raycast/utils";
import type { Repository } from "@/types";
import { errorMessage, showFailure } from "@/lib/failure";
import type { GitHubConnection } from "@/lib/github";
import { octicon } from "@/lib/icons";
import {
  buildSearchQuery,
  extractFilters,
  matchesFilters,
  needsViewerLogin,
  stripQualifiers,
  withFilters,
} from "@/lib/search-query";
import { type SearchFailure, useRepositories } from "@/hooks/useRepositories";
import { useRepositoryReleases } from "@/hooks/useRepositoryReleases";
import { useViewerOwners } from "@/hooks/useViewerOwners";
import { useVisitedRepositories } from "@/hooks/useVisitedRepositories";
import { FilterActions, type OwnerChoices } from "@/components/filter-actions";
import { SearchEmptyView } from "@/components/search-empty-view";
import { OpenInWebIDEAction, VSCODE_ICON } from "@/components/website";
import { getAccessoryTitle, getIcon, getSubtitle } from "@/utils";

const github = OAuthService.github({
  scope: "repo read:org read:user",
  personalAccessToken: getPreferenceValues<Preferences>().token || undefined,
});

// Raycast runs in Node, where use-debounce v10 disables callbacks unless explicitly enabled.
const SEARCH_DEBOUNCE_OPTIONS: Options = { debounceOnServer: true };

// Same sort values as the GitHub extension's Search Repositories. GitHub ignores sort:created, so
// the oldest-first option sorts by last update.
const SORTS = [
  { title: "Best Match", value: "best-match", icon: "sparkle" },
  { title: "Most Stars", value: "stars-desc", icon: "star" },
  { title: "Most Forks", value: "forks-desc", icon: "repo-forked" },
  { title: "Recently Updated", value: "updated-desc", icon: "history" },
  { title: "Least Recently Updated", value: "updated-asc", icon: "hourglass" },
];

/** Search bar state, shared by every row's Filters actions and the empty view. */
interface SearchBar {
  searchText: string;
  effectiveQuery: string;
  defaultsQuery: string;
  onSearchTextChange: (text: string) => void;
  owners: OwnerChoices;
}

function Command(props: LaunchProps<{ arguments: Arguments.Index }>) {
  const { token } = getAccessToken();
  const prefs = getPreferenceValues<Preferences>();
  const connection = useMemo<GitHubConnection>(
    () => ({ token, baseUrl: prefs.baseUrl || undefined }),
    [token, prefs.baseUrl],
  );

  // Filters picked from the Actions panel (or typed) are remembered and restored on the next launch.
  const [savedFilters, setSavedFilters] = useCachedState("search-filters", "");
  const [searchText, setSearchText] = useState(() =>
    withFilters(props.arguments?.query || props.fallbackText || "", savedFilters),
  );
  // Saved on every change, not after the debounce: closing the command right after deleting a
  // filter must not bring it back on the next launch.
  const updateSearchText = (text: string) => {
    setSearchText(text);
    setSavedFilters(extractFilters(text));
  };
  // A launch that brings its own filters (an argument) makes them the remembered ones too.
  useEffect(() => {
    setSavedFilters(extractFilters(searchText));
  }, []);

  const [sort, setSort] = useState("best-match");
  const sortValue = sort === "best-match" ? undefined : sort;
  const [debouncedSearchText] = useDebounce(searchText, 200, SEARCH_DEBOUNCE_OPTIONS);
  // `effectiveQuery` is the one view of the active filters: what the search bar plus preferences ask
  // for right now, even with no text. Visited rows, the `@me` check and filter checkmarks all read it.
  // `liveQuery` is the same, but empty when there is nothing to search; found rows and failures must
  // match it, so an earlier query's rows never stay actionable. Only the request waits for the debounce.
  const effectiveQuery = buildSearchQuery(searchText, prefs, sortValue);
  const liveQuery = searchText.trim() ? effectiveQuery : "";
  const requestQuery = debouncedSearchText.trim() ? buildSearchQuery(debouncedSearchText, prefs, sortValue) : "";

  const search = useRepositories(requestQuery, connection);
  const results = search.current?.query === liveQuery ? search.current : undefined;
  const failure = search.failure?.query === liveQuery ? search.failure : undefined;
  const visited = useVisitedRepositories();

  const [ownersRequested, setOwnersRequested] = useState(false);
  // The visited-row check needs the viewer's login whenever the search asks for `@me`.
  const owners = useViewerOwners(connection, ownersRequested || needsViewerLogin(effectiveQuery));
  const searchBar: SearchBar = {
    searchText,
    effectiveQuery,
    defaultsQuery: buildSearchQuery("", prefs),
    onSearchTextChange: updateSearchText,
    owners: {
      login: owners.data?.login,
      organizations: owners.data?.organizations ?? [],
      isLoading: owners.isLoading,
      error: owners.error,
      onOpen: () => setOwnersRequested(true),
      onRetry: owners.revalidate,
    },
  };

  const freeText = stripQualifiers(searchText).toLowerCase();
  const visitedRepositories = (visited.repositories ?? []).filter(
    (repository) =>
      repository.nameWithOwner.toLowerCase().includes(freeText) &&
      matchesFilters(repository, effectiveQuery, owners.data?.login),
  );

  const hasRows = visitedRepositories.length > 0 || (results?.nodes.length ?? 0) > 0;

  // One surface per failure: the empty view when nothing is listed, a toast when rows hide it.
  // Rows can arrive after the failure (visited history loads separately), so re-check then, once.
  const toastedFailure = useRef<SearchFailure>(undefined);
  useEffect(() => {
    if (failure && hasRows && toastedFailure.current !== failure) {
      toastedFailure.current = failure;
      showFailure("Failed searching repositories", failure);
    }
  }, [failure, hasRows]);

  const isLoading = searchText !== debouncedSearchText || visited.isLoading || search.isLoading;

  const renderItem = (repository: Repository) => (
    <RepositoryListItem
      key={repository.id}
      repository={repository}
      onVisit={visited.visitRepository}
      onClearVisited={visited.clearRepositories}
      connection={connection}
      searchBar={searchBar}
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={updateSearchText}
      searchBarPlaceholder="Search repositories, or add language:rust, user:@me, stars:>100…"
      searchBarAccessory={
        <List.Dropdown tooltip="Sort" storeValue onChange={setSort}>
          {SORTS.map((option) => (
            <List.Dropdown.Item
              key={option.value}
              title={option.title}
              value={option.value}
              icon={octicon(option.icon)}
            />
          ))}
        </List.Dropdown>
      }
    >
      <SearchEmptyView
        {...searchBar}
        query={liveQuery}
        isLoading={isLoading}
        failure={failure}
        baseUrl={connection.baseUrl}
        onRetry={search.revalidate}
      />
      <List.Section title="Visited Repositories" subtitle={String(visitedRepositories.length)}>
        {visitedRepositories.map(renderItem)}
      </List.Section>
      <List.Section
        title="Found Repositories"
        subtitle={results ? results.repositoryCount.toLocaleString() : undefined}
      >
        {results?.nodes.map(renderItem)}
      </List.Section>
    </List>
  );
}

export default withAccessToken(github)(Command);

function RepositoryListItem(props: {
  repository: Repository;
  onVisit: (repository: Repository) => void;
  onClearVisited: () => Promise<void>;
  connection: GitHubConnection;
  searchBar: SearchBar;
}) {
  return (
    <List.Item
      icon={getIcon(props.repository)}
      title={props.repository.nameWithOwner}
      subtitle={getSubtitle(props.repository)}
      actions={<Actions {...props} />}
      accessories={[{ text: getAccessoryTitle(props.repository) }]}
    />
  );
}

function Actions(props: {
  repository: Repository;
  onVisit: (repository: Repository) => void;
  onClearVisited: () => Promise<void>;
  connection: GitHubConnection;
  searchBar: SearchBar;
}) {
  const { repository, connection, searchBar } = props;
  const { push } = useNavigation();
  const visit = () => props.onVisit(repository);
  const { cloneEditor } = getPreferenceValues<Preferences>();
  const editor = cloneEditor === "cursor" || cloneEditor === "vscode-insiders" ? cloneEditor : "vscode";
  const editorName = { cursor: "Cursor", "vscode-insiders": "VS Code Insiders", vscode: "VS Code" }[editor];

  return (
    <ActionPanel title={repository.nameWithOwner}>
      <ActionPanel.Section>
        <Action.OpenInBrowser url={repository.url} onOpen={visit} />
        <OpenInWebIDEAction repository={repository} onOpen={visit} />
      </ActionPanel.Section>
      <ActionPanel.Section title="Repository">
        <Action.OpenInBrowser
          icon={octicon("git-pull-request")}
          title="Open Pull Requests"
          url={`${repository.url}/pulls`}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "g" },
            Windows: { modifiers: ["ctrl", "shift"], key: "g" },
          }}
          onOpen={visit}
        />
        {repository.hasIssuesEnabled && (
          <Action.OpenInBrowser
            icon={octicon("issue-opened")}
            title="Open Issues"
            url={`${repository.url}/issues`}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
            onOpen={visit}
          />
        )}
        {repository.hasWikiEnabled && (
          <Action.OpenInBrowser
            icon={octicon("book")}
            title="Open Wiki"
            url={`${repository.url}/wiki`}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "w" },
              Windows: { modifiers: ["ctrl", "shift"], key: "w" },
            }}
            onOpen={visit}
          />
        )}
        {repository.hasProjectsEnabled && (
          <Action.OpenInBrowser
            icon={octicon("project")}
            title="Open Projects"
            url={`${repository.url}/projects`}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "p" },
              Windows: { modifiers: ["ctrl", "shift"], key: "p" },
            }}
            onOpen={visit}
          />
        )}
        {repository.releases?.totalCount > 0 && (
          <Action
            icon={octicon("tag")}
            title="Browse Releases"
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "b" },
              Windows: { modifiers: ["ctrl", "shift"], key: "b" },
            }}
            onAction={() => push(<ReleaseView repository={repository} connection={connection} />)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Clone">
        <Action.CopyToClipboard
          icon={octicon("repo-clone")}
          title="Copy Clone Command"
          content={`git clone ${repository.url}`}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "," },
            Windows: { modifiers: ["ctrl", "shift"], key: "," },
          }}
        />
        <Action.OpenInBrowser
          icon={editor === "cursor" ? octicon("repo-clone") : VSCODE_ICON}
          title={`Clone in ${editorName}`}
          url={`${editor}://vscode.git/clone?url=${encodeURIComponent(repository.url)}`}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard
          title="Copy Repository URL"
          content={repository.url}
          shortcut={Keyboard.Shortcut.Common.CopyDeeplink}
        />
        <Action.CopyToClipboard
          title="Copy Name with Owner"
          content={repository.nameWithOwner}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
      </ActionPanel.Section>
      <FilterActions {...searchBar} />
      <ActionPanel.Section title="History">
        <ClearVisitedAction onClear={props.onClearVisited} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function ClearVisitedAction(props: { onClear: () => Promise<void> }) {
  async function handleClear() {
    const confirmed = await confirmAlert({
      title: "Clear Visited Repositories?",
      message: "This removes every repository from the Visited Repositories section.",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      await props.onClear();
      await showToast({ style: Toast.Style.Success, title: "Cleared visited repositories" });
    } catch (error) {
      await showFailure("Failed clearing visited repositories", error);
    }
  }

  return (
    <Action
      icon={Icon.Trash}
      title="Clear Visited Repositories"
      style={Action.Style.Destructive}
      onAction={handleClear}
    />
  );
}

function ReleaseView(props: { repository: Repository; connection: GitHubConnection }) {
  const { repository } = props;
  const { data: releases, isLoading, error, revalidate } = useRepositoryReleases(repository, props.connection);

  // One surface per failure: the empty view below when nothing is listed, a toast when cached releases hide it.
  useEffect(() => {
    if (error && releases.length > 0) {
      showFailure("Failed fetching repository releases", error);
    }
  }, [error]);

  return (
    <List isLoading={isLoading}>
      {error && !isLoading ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't Load Releases"
          description="Check your connection or access token, then try again."
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action.OpenInBrowser title="Open Releases on GitHub" url={`${repository.url}/releases`} />
              <Action
                title="Copy Error"
                icon={Icon.CopyClipboard}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={() => Clipboard.copy(errorMessage(error))}
              />
            </ActionPanel>
          }
        />
      ) : null}
      {releases.map((release) => {
        const publishedAt = new Date(release.publishedAt);
        const publishedAtString = `${publishedAt.toLocaleDateString()} ${publishedAt.toLocaleTimeString()}`;

        return (
          <List.Item
            key={release.id}
            icon={octicon("tag")}
            title={release.tagName}
            subtitle={release.name || ""}
            actions={
              <ActionPanel title={repository.nameWithOwner}>
                {release.description && (
                  <Action.Push
                    title="View Release Detail"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "j" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "j" },
                    }}
                    icon={Icon.Eye}
                    target={
                      <Detail
                        markdown={release.description}
                        actions={
                          <ActionPanel title={repository.nameWithOwner}>
                            <Action.OpenInBrowser url={release.url} />
                          </ActionPanel>
                        }
                      />
                    }
                  />
                )}
                <Action.OpenInBrowser url={release.url} />
              </ActionPanel>
            }
            accessories={[{ text: publishedAtString }]}
          />
        );
      })}
    </List>
  );
}
