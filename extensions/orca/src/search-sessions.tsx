import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
} from "@raycast/api";
import { useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import { useState } from "react";

import { openOrcaAndClose } from "./open-orca.ts";
import { SLOW_CALL, callOrca } from "./orca.ts";
import { shortenHomePath } from "./paths.ts";
import {
  SearchHit,
  SearchIndexStatus,
  SearchResponse,
  formatSnippetMarkdown,
  parseSearchIndexStatus,
  parseSearchResponse,
} from "./search.ts";
import { formatDateTime, formatSince } from "./time.ts";

type SortOrder = "relevance" | "newest";

const RESULT_LIMIT = "30";
const ALL_AGENTS = "all";
const TOGGLE_DETAIL_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd"],
  key: "d",
};
const TOGGLE_SORT_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd"],
  key: "s",
};

async function loadIndexStatus(orcaPath: string): Promise<SearchIndexStatus> {
  return parseSearchIndexStatus(
    await callOrca<unknown>(
      orcaPath,
      ["search", "--index-status", "--json"],
      SLOW_CALL,
    ),
  );
}

async function searchSessions(
  orcaPath: string,
  query: string,
  agent: string,
  sort: SortOrder,
): Promise<SearchResponse> {
  // `--query=<text>` in one argument: text that starts with `--` would
  // otherwise be read as a flag.
  const args = [
    "search",
    `--query=${query}`,
    "--limit",
    RESULT_LIMIT,
    "--sort",
    sort,
  ];
  if (agent !== ALL_AGENTS) args.push("--agent", agent);
  return parseSearchResponse(
    await callOrca<unknown>(orcaPath, [...args, "--json"], SLOW_CALL),
  );
}

function hitMarkdown(hit: SearchHit): string {
  const parts: string[] = [`### ${hit.title}`];
  if (hit.snippet) {
    const roleLabel =
      hit.evidenceRole === "user"
        ? "You"
        : hit.evidenceRole === "assistant"
          ? hit.agent
          : "Match";
    parts.push(`**${roleLabel}**\n\n${formatSnippetMarkdown(hit.snippet)}`);
  } else {
    parts.push("*No preview snippet available.*");
  }
  if (hit.resumeCommand) {
    parts.push(`**Resume Command**\n\n\`\`\`sh\n${hit.resumeCommand}\n\`\`\``);
  }
  return parts.join("\n\n---\n\n");
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

type HitItemProps = {
  hit: SearchHit;
  showingDetail: boolean;
  onToggleDetail: () => void;
  sort: SortOrder;
  onToggleSort: () => void;
  onRefresh: () => void;
};

function HitItem({
  hit,
  showingDetail,
  onToggleDetail,
  sort,
  onToggleSort,
  onRefresh,
}: HitItemProps) {
  const nowMs = Date.now();
  const shortCwd = hit.cwd ? shortenHomePath(hit.cwd) : null;
  const updatedSince =
    hit.updatedAt !== null ? formatSince(hit.updatedAt, nowMs) : null;

  return (
    <List.Item
      id={`${hit.agent}:${hit.sessionId}`}
      title={hit.title}
      subtitle={showingDetail ? undefined : (shortCwd ?? undefined)}
      icon={Icon.Message}
      accessories={
        showingDetail
          ? []
          : [
              { tag: hit.agent },
              ...(updatedSince !== null ? [{ text: updatedSince }] : []),
            ]
      }
      detail={
        <List.Item.Detail
          markdown={hitMarkdown(hit)}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Agent" text={hit.agent} />
              {shortCwd && (
                <List.Item.Detail.Metadata.Label
                  title="Project"
                  text={shortCwd}
                />
              )}
              {hit.branch && (
                <List.Item.Detail.Metadata.Label
                  title="Branch"
                  text={hit.branch}
                />
              )}
              {hit.messageCount !== null && (
                <List.Item.Detail.Metadata.Label
                  title="Messages"
                  text={formatCount(hit.messageCount)}
                />
              )}
              {hit.updatedAt !== null && (
                <List.Item.Detail.Metadata.Label
                  title="Updated"
                  text={`${updatedSince} (${formatDateTime(hit.updatedAt)})`}
                />
              )}
              <List.Item.Detail.Metadata.Label
                title="Session ID"
                text={hit.sessionId}
              />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {hit.resumeCommand && (
            <Action.CopyToClipboard
              title="Copy Resume Command"
              content={hit.resumeCommand}
            />
          )}
          {hit.resumeCommand && (
            <Action.Paste
              title="Paste Resume Command"
              content={hit.resumeCommand}
            />
          )}
          {hit.cwd && (
            <Action.ShowInFinder
              title="Open Project Folder in Finder"
              path={hit.cwd}
            />
          )}
          {hit.filePath && (
            <Action.ShowInFinder
              title="Reveal Transcript in Finder"
              path={hit.filePath}
            />
          )}
          <Action
            title={showingDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={TOGGLE_DETAIL_SHORTCUT}
            onAction={onToggleDetail}
          />
          <Action
            title={
              sort === "relevance" ? "Sort by Newest" : "Sort by Relevance"
            }
            icon={Icon.Switch}
            shortcut={TOGGLE_SORT_SHORTCUT}
            onAction={onToggleSort}
          />
          <Action.CopyToClipboard
            title="Copy Session ID"
            content={hit.sessionId}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { orcaPath } = getPreferenceValues<Preferences.SearchSessions>();
  const [searchText, setSearchText] = useState("");
  const [selectedAgent, setSelectedAgent] = useState(ALL_AGENTS);
  const [sort, setSort] = useState<SortOrder>("relevance");
  const [showingDetail, setShowingDetail] = useCachedState(
    "searchSessionsShowingDetail",
    true,
  );

  const toggleDetail = () => setShowingDetail((current) => !current);
  const toggleSort = () =>
    setSort((current) => (current === "relevance" ? "newest" : "relevance"));

  const {
    data: indexStatus,
    isLoading: isLoadingStatus,
    revalidate: revalidateStatus,
  } = useCachedPromise(loadIndexStatus, [orcaPath], {
    failureToastOptions: { title: "Could not check the search index" },
  });

  const trimmedQuery = searchText.trim();
  const isDisabled = indexStatus?.enabled === false;
  const shouldSearch = trimmedQuery.length > 0 && !isDisabled;

  const {
    data: searchData,
    isLoading: isSearching,
    error: searchError,
    revalidate: revalidateSearch,
  } = usePromise(
    searchSessions,
    [orcaPath, trimmedQuery, selectedAgent, sort],
    {
      execute: shouldSearch,
      failureToastOptions: { title: "Could not search sessions" },
    },
  );

  const unavailableDisabled =
    isDisabled ||
    (searchData?.kind === "unavailable" && searchData.reason === "disabled");
  const hits = searchData?.kind === "results" ? searchData.hits : [];
  const hasResults = shouldSearch && hits.length > 0;

  let sectionTitle = "";
  if (searchData?.kind === "results") {
    const countLabel = searchData.hasMore
      ? `${hits.length}+ Results`
      : `${hits.length} Result${hits.length === 1 ? "" : "s"}`;
    const sortLabel = sort === "relevance" ? "Relevance" : "Newest";
    const durationLabel =
      searchData.durationMs !== null
        ? `${Math.round(searchData.durationMs)} ms`
        : null;
    sectionTitle = [countLabel, sortLabel, durationLabel]
      .filter(Boolean)
      .join(" · ");
  }

  let emptyDescription =
    "Type keywords to search across your indexed Orca agent conversations.";
  if (indexStatus?.enabled) {
    if (
      indexStatus.phase === "indexing" &&
      indexStatus.filesDue > indexStatus.filesIndexed
    ) {
      emptyDescription = `Indexing in progress (${formatCount(indexStatus.filesIndexed)} / ${formatCount(indexStatus.filesDue)} files). You can already start searching.`;
    } else if (indexStatus.filesIndexed > 0) {
      emptyDescription = `Search across ${formatCount(indexStatus.filesIndexed)} indexed sessions (${formatCount(indexStatus.messagesIndexed)} messages).`;
    }
  }

  const refreshAll = () => {
    revalidateStatus();
    if (shouldSearch) revalidateSearch();
  };

  return (
    <List
      isLoading={isLoadingStatus || (shouldSearch && isSearching)}
      isShowingDetail={hasResults && showingDetail}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search across all agent conversations…"
      searchBarAccessory={
        !unavailableDisabled &&
        indexStatus &&
        indexStatus.sessionsByAgent.length > 0 ? (
          <List.Dropdown
            tooltip="Filter by Agent"
            value={selectedAgent}
            onChange={setSelectedAgent}
          >
            <List.Dropdown.Item title="All Agents" value={ALL_AGENTS} />
            <List.Dropdown.Section title="Indexed Agents">
              {indexStatus.sessionsByAgent.map(({ agent, count }) => (
                <List.Dropdown.Item
                  key={agent}
                  title={`${agent} (${formatCount(count)})`}
                  value={agent}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {unavailableDisabled ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Session search is disabled"
          description="Enable session search indexing in Orca Settings to search across all your past agent conversations."
          actions={
            <ActionPanel>
              <Action
                title="Open Orca"
                icon={Icon.AppWindow}
                onAction={openOrcaAndClose}
              />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidateStatus}
              />
            </ActionPanel>
          }
        />
      ) : searchData?.kind === "unavailable" ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Session search is unavailable"
          description={`Orca reported session search as unavailable (${searchData.reason}).`}
          actions={
            <ActionPanel>
              <Action
                title="Open Orca"
                icon={Icon.AppWindow}
                onAction={openOrcaAndClose}
              />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refreshAll}
              />
            </ActionPanel>
          }
        />
      ) : searchError && shouldSearch ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not reach Orca"
          description={searchError.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidateSearch}
              />
            </ActionPanel>
          }
        />
      ) : trimmedQuery.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search agent sessions"
          description={emptyDescription}
          actions={
            <ActionPanel>
              <Action
                title="Refresh Index Status"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidateStatus}
              />
              <Action
                title="Open Orca"
                icon={Icon.AppWindow}
                onAction={openOrcaAndClose}
              />
            </ActionPanel>
          }
        />
      ) : !isSearching && hits.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matching sessions"
          description={`No indexed conversations matched "${trimmedQuery}".`}
        />
      ) : null}
      {hasResults && (
        <List.Section title={sectionTitle}>
          {hits.map((hit) => (
            <HitItem
              key={`${hit.agent}:${hit.sessionId}`}
              hit={hit}
              showingDetail={showingDetail}
              onToggleDetail={toggleDetail}
              sort={sort}
              onToggleSort={toggleSort}
              onRefresh={refreshAll}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
