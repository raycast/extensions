import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, type LaunchProps, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ExtensionActionSection } from "./components/CommonActions";
import { JumpToPageForm } from "./components/ThreadForms";
import { ThreadReaderView } from "./components/ThreadReaderView";
import { UserProfileView } from "./components/UserProfileView";
import { mippedClient } from "./lib/client";
import { getErrorDescription } from "./lib/errors";
import { useScopedRequestState, useSessionVersion } from "./lib/hooks";
import {
  escapeMarkdownText,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "./lib/markdown";
import type { SearchItem } from "./lib/types";
import { FORUM_BASE, parseThreadRefInput } from "./lib/urls";

type SearchMode =
  | "posts-date"
  | "posts-relevance"
  | "threads-date"
  | "threads-relevance"
  | "titles-date"
  | "threads-replies"
  | "threads-last_update";

interface SelectedForumFilter {
  nodeId: number;
  title: string;
}

function ForumFilterPicker({
  currentFilter,
  onSelect,
}: {
  currentFilter: SelectedForumFilter | null;
  onSelect: (filter: SelectedForumFilter | null) => void;
}) {
  const { pop } = useNavigation();
  const abortable = useRef<AbortController | undefined>(undefined);
  const { data, isLoading, error, revalidate } = usePromise(
    async () => mippedClient.listCategories(false, abortable.current?.signal),
    [],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Forum List",
      },
    },
  );

  const forums = (data?.items ?? []).filter((f) => f.node_id > 0);

  return (
    <List isLoading={isLoading} navigationTitle="Filter Search by Forum" searchBarPlaceholder="Filter Mipped forums...">
      {error && forums.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(error).title}
          description={getErrorDescription(error).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="Scope">
            <List.Item
              key="scope-all-0"
              title="All Forums"
              subtitle="Search across every Mipped section"
              icon={currentFilter === null ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Globe}
              actions={
                <ActionPanel>
                  <Action
                    title="Search All Forums"
                    icon={Icon.Globe}
                    onAction={() => {
                      onSelect(null);
                      pop();
                    }}
                  />
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="Forums" subtitle={`${forums.length} forums`}>
            {forums.map((forum, idx) => {
              const isSelected = currentFilter?.nodeId === forum.node_id;
              const prefix = forum.is_subforum ? "↳ " : "";
              return (
                <List.Item
                  key={`filter-forum-${forum.node_id}-${idx}`}
                  title={`${prefix}${forum.title}`}
                  subtitle={forum.parent_forum || forum.parent_category}
                  icon={isSelected ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Folder}
                  accessories={[{ text: `#${forum.node_id}` }]}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Select Forum Filter"
                        icon={Icon.Filter}
                        onAction={() => {
                          onSelect({ nodeId: forum.node_id, title: forum.title });
                          pop();
                        }}
                      />
                      <Action.OpenInBrowser title="Open Forum in Browser" url={forum.url} />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}

function parseModeConfig(mode: SearchMode): {
  threadsOnly: boolean;
  titleOnly: boolean;
  order: "date" | "relevance" | "replies" | "last_update";
} {
  switch (mode) {
    case "posts-relevance":
      return { threadsOnly: false, titleOnly: false, order: "relevance" };
    case "threads-date":
      return { threadsOnly: true, titleOnly: false, order: "date" };
    case "threads-relevance":
      return { threadsOnly: true, titleOnly: false, order: "relevance" };
    case "titles-date":
      return { threadsOnly: true, titleOnly: true, order: "date" };
    case "threads-replies":
      return { threadsOnly: true, titleOnly: false, order: "replies" };
    case "threads-last_update":
      return { threadsOnly: true, titleOnly: false, order: "last_update" };
    default:
      return { threadsOnly: false, titleOnly: false, order: "date" };
  }
}

export default function SearchForumCommand(props: LaunchProps) {
  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const [mode, setMode] = useState<SearchMode>("posts-date");
  const [page, setPage] = useState(1);
  const [forumFilter, setForumFilter] = useState<SelectedForumFilter | null>(null);
  const [showDetail, setShowDetail] = useState(true);
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const trimmedQuery = searchText.trim();
  const directRef = parseThreadRefInput(trimmedQuery);
  const isPureMippedUrl = Boolean(directRef?.isMippedUrl);
  const shouldFetch = trimmedQuery.length >= 2 && !isPureMippedUrl;

  const requestKey = `${trimmedQuery}|${mode}|${page}|${forumFilter?.nodeId ?? ""}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      query: string,
      activeMode: SearchMode,
      pg: number,
      nodeId: number | undefined,
      ver: number,
    ): Promise<{ key: string; items: SearchItem[]; totalPages: number; searchUrl: string }> => {
      const key = `${query}|${activeMode}|${pg}|${nodeId ?? ""}|${ver}`;
      activeFetchKeyRef.current = key;
      if (query.length < 2) {
        return { key, items: [], totalPages: 1, searchUrl: "" };
      }
      const cfg = parseModeConfig(activeMode);
      const res = await mippedClient.searchForum({
        query,
        searchType: "post",
        threadsOnly: cfg.threadsOnly,
        titleOnly: cfg.titleOnly,
        order: cfg.order,
        forumNodeId: nodeId,
        page: pg,
        signal: abortable.current?.signal,
      });
      return {
        key,
        items: res.items,
        totalPages: res.total_pages,
        searchUrl: res.search_url,
      };
    },
    [trimmedQuery, mode, page, forumFilter?.nodeId, sessionVersion],
    {
      abortable,
      execute: shouldFetch,
      failureToastOptions: {
        title: "Mipped Search Failed",
      },
    },
  );

  const activeData = data?.key === requestKey ? data : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const items = activeData?.items ?? [];
  const totalPages = activeData?.totalPages ?? 1;
  const effectiveLoading = isKeyLoading(shouldFetch);
  const hasAnyItem = Boolean(directRef) || items.length > 0;

  function renderSearchControlActions(inEmptyView = false) {
    return (
      <>
        <ActionPanel.Section title="Search Filters">
          <Action.Push
            title={forumFilter ? `Change Forum Filter (${forumFilter.title})` : "Filter by Forum"}
            icon={Icon.Filter}
            shortcut={inEmptyView ? undefined : modShortcut(["shift"], "f")}
            target={
              <ForumFilterPicker
                currentFilter={forumFilter}
                onSelect={(next) => {
                  setForumFilter(next);
                  setPage(1);
                }}
              />
            }
          />
          {forumFilter && (
            <Action
              title="Clear Forum Filter"
              icon={Icon.XMarkCircle}
              onAction={() => {
                setForumFilter(null);
                setPage(1);
              }}
            />
          )}
          <Action
            title={showDetail ? "Hide Preview Pane" : "Show Preview Pane"}
            icon={Icon.Sidebar}
            shortcut={modShortcut(["shift"], "d")}
            onAction={() => setShowDetail((v) => !v)}
          />
        </ActionPanel.Section>
        {items.length > 0 && (
          <ActionPanel.Section title="Pagination">
            {page < totalPages && (
              <Action
                title="Next Page"
                icon={Icon.ArrowRight}
                shortcut={modShortcut(["shift"], "arrowRight")}
                onAction={() => setPage((p) => Math.min(totalPages, p + 1))}
              />
            )}
            {page > 1 && (
              <Action
                title="Previous Page"
                icon={Icon.ArrowLeft}
                shortcut={modShortcut(["shift"], "arrowLeft")}
                onAction={() => setPage((p) => Math.max(1, p - 1))}
              />
            )}
            {totalPages > 1 && (
              <Action.Push
                title="Jump to Page"
                icon={Icon.Hashtag}
                shortcut={modShortcut(["shift"], "g")}
                target={
                  <JumpToPageForm currentPage={page} totalPages={totalPages} onJump={(target) => setPage(target)} />
                }
              />
            )}
          </ActionPanel.Section>
        )}
        <ExtensionActionSection onRefresh={shouldFetch ? revalidate : undefined} />
      </>
    );
  }

  const directTitle = directRef
    ? directRef.threadId
      ? directRef.page
        ? `Open Thread #${directRef.threadId} (Page ${directRef.page})`
        : `Open Thread #${directRef.threadId}`
      : directRef.postId
        ? `Open Post #${directRef.postId}`
        : `Open Mipped Thread`
    : "";

  const directOpenUrl = directRef?.rawUrl || directRef?.canonicalUrl || FORUM_BASE;

  return (
    <List
      isLoading={effectiveLoading}
      filtering={false}
      throttle={true}
      searchText={searchText}
      onSearchTextChange={(text) => {
        setSearchText(text);
        setPage(1);
      }}
      isShowingDetail={showDetail && hasAnyItem}
      searchBarPlaceholder={
        forumFilter
          ? `Search in ${forumFilter.title} or paste a Mipped URL...`
          : "Search Mipped threads & posts, or paste a thread URL / ID..."
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search Type and Sort"
          value={mode}
          onChange={(val) => {
            setMode(val as SearchMode);
            setPage(1);
          }}
        >
          <List.Dropdown.Section title="Posts">
            <List.Dropdown.Item title="Posts — Newest First" value="posts-date" />
            <List.Dropdown.Item title="Posts — Relevance" value="posts-relevance" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Threads">
            <List.Dropdown.Item title="Threads — Newest First" value="threads-date" />
            <List.Dropdown.Item title="Threads — Relevance" value="threads-relevance" />
            <List.Dropdown.Item title="Titles Only — Newest First" value="titles-date" />
            <List.Dropdown.Item title="Threads — Most Replies" value="threads-replies" />
            <List.Dropdown.Item title="Threads — Latest Activity" value="threads-last_update" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {!trimmedQuery ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search Mipped Forum"
          description="Type keywords (2+ characters) to search Mipped threads and posts, or paste any mipped.com thread/post URL or numeric thread ID to open directly."
          actions={<ActionPanel>{renderSearchControlActions(true)}</ActionPanel>}
        />
      ) : activeError && !hasAnyItem ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : !hasAnyItem && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={trimmedQuery.length < 2 ? "Keep Typing to Search" : "No Matching Results"}
          description={
            trimmedQuery.length < 2
              ? "Enter at least 2 characters to query Mipped search."
              : `No Mipped results matched "${trimmedQuery}". Try adjusting sort/type or clearing the forum filter.`
          }
          actions={<ActionPanel>{renderSearchControlActions(true)}</ActionPanel>}
        />
      ) : (
        <>
          {directRef && (
            <List.Section title="Direct Lookup" subtitle="Press Enter to open in Thread Reader">
              <List.Item
                key="direct-lookup-0"
                icon={{ source: Icon.Link, tintColor: Color.Orange }}
                title={directTitle}
                subtitle={trimmedQuery}
                accessories={[
                  ...(directRef.page ? [{ tag: { value: `Page ${directRef.page}`, color: Color.Blue } }] : []),
                  ...(directRef.postId ? [{ tag: { value: `Post #${directRef.postId}`, color: Color.Green } }] : []),
                ]}
                detail={
                  <List.Item.Detail
                    markdown={sanitizeMarkdownForRaycast(
                      `### ${escapeMarkdownText(directTitle)}\n\nOpen directly in the paginated Mipped Thread Reader${directRef.page ? ` starting at **Page ${directRef.page}**` : ""}.`,
                    )}
                    metadata={
                      <List.Item.Detail.Metadata>
                        {directRef.threadId && (
                          <List.Item.Detail.Metadata.Label title="Thread ID" text={String(directRef.threadId)} />
                        )}
                        {directRef.postId && (
                          <List.Item.Detail.Metadata.Label title="Post ID" text={String(directRef.postId)} />
                        )}
                        {directRef.page && (
                          <List.Item.Detail.Metadata.Label title="Page" text={String(directRef.page)} />
                        )}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Direct Open">
                      <Action.Push
                        title="Open in Thread Reader"
                        icon={Icon.Book}
                        target={
                          <ThreadReaderView
                            threadRef={trimmedQuery}
                            initialPage={directRef.page}
                            focusPostId={directRef.postId}
                          />
                        }
                      />
                      <Action.OpenInBrowser title="Open in Browser" url={directOpenUrl} />
                      <Action.CopyToClipboard
                        title="Copy URL"
                        content={directOpenUrl}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    {renderSearchControlActions()}
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          {items.length > 0 && (
            <List.Section
              title={forumFilter ? `Results in ${forumFilter.title}` : "Search Results"}
              subtitle={`Page ${page} of ${totalPages} · ${items.length} shown`}
            >
              {items.map((item, idx) => {
                const title = item.prefix ? `[${item.prefix}] ${item.title}` : item.title;
                const detailMd = sanitizeMarkdownForRaycast(
                  [
                    `### ${escapeMarkdownText(title)}`,
                    item.snippet ? escapeMarkdownText(item.snippet) : "_No preview snippet returned._",
                    item.has_masked_hide
                      ? "> *This post contains hidden content that may require sign-in or account stats.*"
                      : "",
                  ]
                    .filter(Boolean)
                    .join("\n\n"),
                );

                return (
                  <List.Item
                    key={`search-${item.post_id ?? item.thread_id ?? item.url}-${idx}`}
                    icon={item.kind === "thread" ? Icon.TextDocument : Icon.Message}
                    title={truncateText(title, 74).text}
                    subtitle={showDetail ? undefined : item.forum || item.author}
                    accessories={[
                      ...(item.has_masked_hide ? [{ tag: { value: "Hide", color: Color.Orange } }] : []),
                      ...(item.post_number ? [{ tag: { value: item.post_number, color: Color.SecondaryText } }] : []),
                      ...(item.created_at ? [{ text: formatDisplayDate(item.created_at) }] : []),
                    ]}
                    detail={
                      <List.Item.Detail
                        markdown={detailMd}
                        metadata={
                          <List.Item.Detail.Metadata>
                            {item.author && <List.Item.Detail.Metadata.Label title="Author" text={item.author} />}
                            {item.forum && <List.Item.Detail.Metadata.Label title="Forum" text={item.forum} />}
                            {item.created_at && (
                              <List.Item.Detail.Metadata.Label title="Date" text={formatDisplayDate(item.created_at)} />
                            )}
                            {item.post_number && (
                              <List.Item.Detail.Metadata.Label title="Post" text={item.post_number} />
                            )}
                          </List.Item.Detail.Metadata>
                        }
                      />
                    }
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Result">
                          <Action.Push
                            title="Open in Thread Reader"
                            icon={Icon.Book}
                            target={
                              <ThreadReaderView
                                threadRef={item.url}
                                focusPostId={item.post_id}
                                titleHint={item.title}
                              />
                            }
                          />
                          <Action.OpenInBrowser title="Open in Browser" url={item.url} />
                          {item.author_id && (
                            <Action.Push
                              title="Inspect Author Profile"
                              icon={Icon.Person}
                              shortcut={modShortcut(["shift"], "u")}
                              target={<UserProfileView userRef={item.author_id} usernameHint={item.author} />}
                            />
                          )}
                          <Action.CopyToClipboard
                            title="Copy Result URL"
                            content={item.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        {renderSearchControlActions()}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
