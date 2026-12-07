import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, type LaunchProps, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ExtensionActionSection } from "./components/CommonActions";
import { NewsArticleView } from "./components/NewsAndDeviceViews";
import { JumpToPageForm } from "./components/TopicForms";
import { PostDetailView, TopicReaderView } from "./components/TopicReaderView";
import { UserProfileView } from "./components/UserProfileView";
import { fourPda } from "./lib/client";
import { getErrorDescription } from "./lib/errors";
import { useScopedRequestState } from "./lib/hooks";
import {
  buildKeyValueTable,
  escapeMarkdownLinkLabel,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "./lib/markdown";
import type { ForumPost, NewsFeedItem, SearchTopicItem } from "./lib/types";
import { FORUM_BASE, SITE_ORIGIN } from "./lib/urls";

type SearchMode = "topics-rel" | "topics-dd" | "topics-da" | "posts-rel" | "posts-dd" | "site-news";

interface SelectedForumFilter {
  id: number;
  name: string;
}

interface ForumFilterPickerProps {
  currentFilter: SelectedForumFilter | null;
  onSelect: (filter: SelectedForumFilter | null) => void;
}

function ForumFilterPicker({ currentFilter, onSelect }: ForumFilterPickerProps) {
  const { pop } = useNavigation();
  const abortable = useRef<AbortController | undefined>(undefined);
  const { data, isLoading, error, revalidate } = usePromise(
    async () => fourPda.getForumTree(false, abortable.current?.signal),
    [],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Forum List",
      },
    },
  );

  const forums = data?.items ?? [];

  return (
    <List isLoading={isLoading} navigationTitle="Filter Search by Forum" searchBarPlaceholder="Filter 4PDA forums...">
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
              title="All Forums"
              subtitle="Search across all 4PDA forum sections"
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
            {forums.map((forum) => {
              const indent = forum.depth > 0 ? "  ".repeat(Math.min(forum.depth, 3)) + "↳ " : "";
              const isSelected = currentFilter?.id === forum.id;
              return (
                <List.Item
                  key={forum.id}
                  title={`${indent}${forum.name}`}
                  subtitle={`#${forum.id}`}
                  icon={isSelected ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Folder}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Select Forum Filter"
                        icon={Icon.Filter}
                        onAction={() => {
                          onSelect({ id: forum.id, name: forum.name });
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

function parseDirectTopicUrl(query: string): { topicId: number; postId?: number; page?: number } | null {
  const trimmed = query.trim();
  if (!/4pda\.(?:to|ru)/i.test(trimmed)) return null;
  try {
    const parsed = fourPda.parseTopicInput(trimmed);
    const page = parsed.st !== undefined ? Math.floor(parsed.st / 20) + 1 : undefined;
    return { topicId: parsed.topic_id, postId: parsed.post_id, page };
  } catch {
    return null;
  }
}

export default function SearchForumCommand(props: LaunchProps) {
  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const [mode, setMode] = useState<SearchMode>("topics-rel");
  const [page, setPage] = useState(1);
  const [forumFilter, setForumFilter] = useState<SelectedForumFilter | null>(null);
  const [showDetail, setShowDetail] = useState(true);
  const [sessionVersion, setSessionVersion] = useState(0);
  const abortable = useRef<AbortController | undefined>(undefined);

  const trimmedQuery = searchText.trim();
  const directTopic = parseDirectTopicUrl(trimmedQuery);
  const shouldFetch = trimmedQuery.length > 0 && !directTopic;
  const requestKey = `${trimmedQuery}|${mode}|${page}|${forumFilter?.id ?? ""}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      query: string,
      activeMode: SearchMode,
      pg: number,
      fid: number | undefined,
      ver: number,
    ): Promise<{
      key: string;
      topics: SearchTopicItem[];
      posts: ForumPost[];
      news: NewsFeedItem[];
      totalPages: number;
      hasNext: boolean;
    }> => {
      const key = `${query}|${activeMode}|${pg}|${fid ?? ""}|${ver}`;
      activeFetchKeyRef.current = key;
      if (!query) {
        return { key, topics: [], posts: [], news: [], totalPages: 1, hasNext: false };
      }

      if (activeMode === "site-news") {
        const res = await fourPda.searchNews({ query, page: pg, signal: abortable.current?.signal });
        return {
          key,
          topics: [],
          posts: [],
          news: res.items,
          totalPages: res.total_pages ?? (res.has_next ? pg + 1 : pg),
          hasNext: res.has_next,
        };
      }

      const [resultKind, sort] = activeMode.split("-") as ["topics" | "posts", "rel" | "dd" | "da"];
      const res = await fourPda.searchForum({
        query,
        result: resultKind,
        sort,
        forumId: fid,
        page: pg,
        signal: abortable.current?.signal,
      });

      if (resultKind === "topics" && res.topicsResult) {
        return {
          key,
          topics: res.topicsResult.topics,
          posts: [],
          news: [],
          totalPages: res.topicsResult.total_pages,
          hasNext: res.topicsResult.has_next,
        };
      }

      const postsRes = res.postsResult;
      return {
        key,
        topics: [],
        posts: postsRes?.posts ?? [],
        news: [],
        totalPages: postsRes?.total_pages ?? 1,
        hasNext: postsRes?.has_next ?? false,
      };
    },
    [trimmedQuery, mode, page, forumFilter?.id, sessionVersion],
    {
      abortable,
      execute: shouldFetch,
      failureToastOptions: {
        title: "4PDA Search Failed",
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
  const topics = activeData?.topics ?? [];
  const posts = activeData?.posts ?? [];
  const news = activeData?.news ?? [];
  const totalPages = activeData?.totalPages ?? 1;
  const hasNext = activeData?.hasNext ?? false;
  const totalCount = topics.length + posts.length + news.length + (directTopic ? 1 : 0);
  const effectiveLoading = isKeyLoading(shouldFetch);

  const refreshAll = () => {
    setSessionVersion((v) => v + 1);
    revalidate();
  };

  const handleSelectForumFilter = (next: SelectedForumFilter | null) => {
    setForumFilter(next);
    setPage(1);
  };

  function renderFilterAndPaginationActions() {
    return (
      <ActionPanel.Section title="Search Controls">
        {mode !== "site-news" && (
          <Action.Push
            title={forumFilter ? `Change Forum Filter (${forumFilter.name})` : "Filter by Forum"}
            icon={Icon.Filter}
            shortcut={modShortcut(["shift"], "f")}
            target={
              <ForumFilterPicker
                currentFilter={forumFilter}
                onSelect={(selected) => {
                  handleSelectForumFilter(selected);
                }}
              />
            }
          />
        )}
        {forumFilter && mode !== "site-news" && (
          <Action title="Clear Forum Filter" icon={Icon.XMarkCircle} onAction={() => handleSelectForumFilter(null)} />
        )}
        {hasNext && (
          <Action
            title="Next Page"
            icon={Icon.ArrowRight}
            shortcut={modShortcut(["shift"], "arrowRight")}
            onAction={() => setPage((p) => p + 1)}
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
            icon={Icon.ArrowRightCircle}
            shortcut={modShortcut(["shift"], "g")}
            target={<JumpToPageForm currentPage={page} totalPages={totalPages} onJump={setPage} />}
          />
        )}
        <Action
          title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
          icon={Icon.Sidebar}
          shortcut={modShortcut(["shift"], "d")}
          onAction={() => setShowDetail((v) => !v)}
        />
      </ActionPanel.Section>
    );
  }

  const scopeSuffix = forumFilter && mode !== "site-news" ? ` · Forum: ${forumFilter.name}` : "";
  const sectionSubtitle = `Page ${page} of ${Math.max(page, totalPages)}${scopeSuffix}`;

  return (
    <List
      isLoading={effectiveLoading}
      searchText={searchText}
      onSearchTextChange={(text) => {
        setSearchText(text);
        setPage(1);
      }}
      throttle
      isShowingDetail={showDetail && totalCount > 0}
      searchBarPlaceholder="Search 4PDA topics, posts, or paste a topic URL..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search Mode & Sort"
          value={mode}
          onChange={(val) => {
            setMode(val as SearchMode);
            setPage(1);
          }}
        >
          <List.Dropdown.Section title="Forum Topics">
            <List.Dropdown.Item title="Topics · Relevance" value="topics-rel" />
            <List.Dropdown.Item title="Topics · Newest" value="topics-dd" />
            <List.Dropdown.Item title="Topics · Oldest" value="topics-da" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Forum Posts">
            <List.Dropdown.Item title="Posts · Relevance" value="posts-rel" />
            <List.Dropdown.Item title="Posts · Newest" value="posts-dd" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Public Site Search">
            <List.Dropdown.Item title="Site & News (No Login)" value="site-news" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {directTopic ? (
        <List.Section title="Direct 4PDA Link">
          <List.Item
            title={`Open Topic #${directTopic.topicId}`}
            subtitle={
              directTopic.postId
                ? `Jump to Post #${directTopic.postId}`
                : directTopic.page && directTopic.page > 1
                  ? `Page ${directTopic.page}`
                  : trimmedQuery
            }
            icon={{ source: Icon.Book, tintColor: Color.Blue }}
            detail={
              <List.Item.Detail
                markdown={[
                  `## Direct Topic Link`,
                  "",
                  buildKeyValueTable([
                    ["Topic ID", String(directTopic.topicId)],
                    ...(directTopic.postId ? [["Post ID", String(directTopic.postId)] as [string, string]] : []),
                    ...(!directTopic.postId && directTopic.page
                      ? [["Page", String(directTopic.page)] as [string, string]]
                      : []),
                    ["URL", `[Open on 4pda.to](${trimmedQuery})`],
                  ]),
                ].join("\n")}
              />
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title="Open Topic"
                  icon={Icon.Book}
                  target={
                    <TopicReaderView
                      topicId={directTopic.topicId}
                      initialPostId={directTopic.postId}
                      initialPage={!directTopic.postId ? directTopic.page : undefined}
                    />
                  }
                />
                <Action.OpenInBrowser title="Open in Browser" url={trimmedQuery} />
                <Action.CopyToClipboard
                  title="Copy URL"
                  content={trimmedQuery}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <ExtensionActionSection onSessionChanged={refreshAll} webUrl={trimmedQuery} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : !trimmedQuery ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search 4PDA Forums"
          description="Type a Russian or English query to search topics and posts, switch to Site & News Search for guest queries, or paste a 4pda.to topic URL."
          actions={
            <ActionPanel>
              <Action.Push
                title={forumFilter ? `Change Forum Filter (${forumFilter.name})` : "Filter by Forum"}
                icon={Icon.Filter}
                target={<ForumFilterPicker currentFilter={forumFilter} onSelect={handleSelectForumFilter} />}
              />
              {forumFilter && (
                <Action
                  title="Clear Forum Filter"
                  icon={Icon.XMarkCircle}
                  onAction={() => handleSelectForumFilter(null)}
                />
              )}
              <Action title="Switch to Site & News Search" icon={Icon.Book} onAction={() => setMode("site-news")} />
              <ExtensionActionSection onSessionChanged={refreshAll} webUrl={`${FORUM_BASE}?act=search`} />
            </ActionPanel>
          }
        />
      ) : activeError && totalCount === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                onSessionChanged={refreshAll}
                primaryRefresh={!getErrorDescription(activeError).needsAuth}
                promoteAuthSetup={getErrorDescription(activeError).needsAuth}
                webUrl={`${FORUM_BASE}?act=search`}
              />
              {mode !== "site-news" && (
                <ActionPanel.Section title="Alternative">
                  <Action
                    title="Search 4PDA Site & News Instead"
                    icon={Icon.Book}
                    onAction={() => {
                      setMode("site-news");
                      setPage(1);
                    }}
                  />
                </ActionPanel.Section>
              )}
            </ActionPanel>
          }
        />
      ) : totalCount === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Results Found"
          description={`No 4PDA results matched "${trimmedQuery}"${scopeSuffix}.`}
          actions={
            <ActionPanel>
              {forumFilter && (
                <Action
                  title="Clear Forum Filter"
                  icon={Icon.XMarkCircle}
                  onAction={() => handleSelectForumFilter(null)}
                />
              )}
              <ExtensionActionSection
                onRefresh={revalidate}
                onSessionChanged={refreshAll}
                primaryRefresh={!forumFilter}
                webUrl={`${FORUM_BASE}?act=search`}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {topics.length > 0 && (
            <List.Section title={`Topics (${topics.length})`} subtitle={sectionSubtitle}>
              {topics.map((topic) => {
                const tableRows: Array<[string, string]> = [
                  ...(topic.forum_name ? [["Forum", escapeMarkdownText(topic.forum_name)] as [string, string]] : []),
                  ...(topic.author ? [["Author", escapeMarkdownText(topic.author)] as [string, string]] : []),
                  ["Replies", formatCount(topic.replies)],
                  ["Views", formatCount(topic.views)],
                  ...(topic.last_post_date
                    ? [["Last Post", escapeMarkdownText(formatDisplayDate(topic.last_post_date))] as [string, string]]
                    : []),
                  ...(topic.last_post_author
                    ? [["Last Author", escapeMarkdownText(topic.last_post_author)] as [string, string]]
                    : []),
                ];
                const detailMd = [
                  `## ${escapeMarkdownText(topic.title)}`,
                  ...(topic.subtitle ? ["", `_${escapeMarkdownText(topic.subtitle)}_`] : []),
                  "",
                  buildKeyValueTable(tableRows, "Topic Info", "Value"),
                ].join("\n");

                return (
                  <List.Item
                    key={topic.topic_id}
                    title={topic.title}
                    subtitle={!showDetail ? topic.forum_name : undefined}
                    icon={
                      topic.has_unread
                        ? { source: Icon.Dot, tintColor: Color.Orange }
                        : { source: Icon.Document, tintColor: Color.Blue }
                    }
                    accessories={
                      !showDetail
                        ? [
                            { text: `${formatCount(topic.replies)} replies` },
                            ...(topic.last_post_date ? [{ text: formatDisplayDate(topic.last_post_date) }] : []),
                          ]
                        : [{ text: formatCount(topic.replies) }]
                    }
                    detail={<List.Item.Detail markdown={detailMd} />}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Topic">
                          <Action.Push
                            title="Open Topic"
                            icon={Icon.Book}
                            target={<TopicReaderView topicId={topic.topic_id} initialTitle={topic.title} />}
                          />
                          <Action.OpenInBrowser title="Open Topic in Browser" url={topic.url} />
                          {topic.author_id && (
                            <Action.Push
                              title="Inspect Author Profile"
                              icon={Icon.Person}
                              shortcut={modShortcut(["shift"], "u")}
                              target={<UserProfileView userId={topic.author_id} initialUsername={topic.author} />}
                            />
                          )}
                          <Action.CopyToClipboard
                            title="Copy Topic URL"
                            content={topic.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        {renderFilterAndPaginationActions()}
                        <ExtensionActionSection
                          onRefresh={revalidate}
                          onSessionChanged={refreshAll}
                          webUrl={topic.url}
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {posts.length > 0 && (
            <List.Section title={`Posts (${posts.length})`} subtitle={sectionSubtitle}>
              {posts.map((post) => {
                const snippet = truncateText(post.text.replace(/\s+/g, " ").trim() || "(Media / Spoiler)", 85).text;
                const detailMd = [
                  `## ${escapeMarkdownText(post.topic_title || `Post #${post.post_id}`)}`,
                  "",
                  buildKeyValueTable([
                    ["Author", escapeMarkdownText(post.author)],
                    ["Date", escapeMarkdownText(formatDisplayDate(post.date))],
                    ["Post ID", `#${post.post_id}`],
                  ]),
                  "",
                  sanitizeMarkdownForRaycast(post.text),
                ].join("\n");

                return (
                  <List.Item
                    key={post.post_id}
                    title={post.topic_title || `Post #${post.post_id}`}
                    subtitle={!showDetail ? `${post.author} · ${snippet}` : post.author}
                    icon={{ source: Icon.Message, tintColor: Color.Blue }}
                    accessories={
                      !showDetail ? [{ text: formatDisplayDate(post.date) }] : [{ text: formatDisplayDate(post.date) }]
                    }
                    detail={<List.Item.Detail markdown={detailMd} />}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Post">
                          {post.topic_id ? (
                            <Action.Push
                              title="Open Topic at Post"
                              icon={Icon.Book}
                              target={
                                <TopicReaderView
                                  topicId={post.topic_id}
                                  initialTitle={post.topic_title}
                                  initialPostId={post.post_id}
                                />
                              }
                            />
                          ) : (
                            <Action.Push
                              title="Read Full Post"
                              icon={Icon.Eye}
                              target={
                                <PostDetailView
                                  post={post}
                                  topicId={post.topic_id ?? 0}
                                  topicTitle={post.topic_title || `Post #${post.post_id}`}
                                />
                              }
                            />
                          )}
                          <Action.OpenInBrowser title="Open Post in Browser" url={post.url} />
                          {post.topic_id && (
                            <Action.Push
                              title="Read Full Post"
                              icon={Icon.Eye}
                              target={
                                <PostDetailView
                                  post={post}
                                  topicId={post.topic_id}
                                  topicTitle={post.topic_title || `Topic #${post.topic_id}`}
                                />
                              }
                            />
                          )}
                          {post.author_id && (
                            <Action.Push
                              title="Inspect Author Profile"
                              icon={Icon.Person}
                              shortcut={modShortcut(["shift"], "u")}
                              target={<UserProfileView userId={post.author_id} initialUsername={post.author} />}
                            />
                          )}
                          <Action.CopyToClipboard
                            title="Copy Post URL"
                            content={post.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        {renderFilterAndPaginationActions()}
                        <ExtensionActionSection
                          onRefresh={revalidate}
                          onSessionChanged={refreshAll}
                          webUrl={post.url}
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {news.length > 0 && (
            <List.Section title={`Site & News (${news.length})`} subtitle={sectionSubtitle}>
              {news.map((item) => {
                const detailMd = [
                  `## ${escapeMarkdownText(item.title)}`,
                  ...(item.thumbnail ? ["", `![${escapeMarkdownLinkLabel(item.title)}](${item.thumbnail})`] : []),
                  "",
                  buildKeyValueTable([
                    ...(item.author ? [["Author", escapeMarkdownText(item.author)] as [string, string]] : []),
                    ...(item.published_at
                      ? [["Published", escapeMarkdownText(formatDisplayDate(item.published_at))] as [string, string]]
                      : []),
                    ...(item.comments_count !== undefined
                      ? [["Comments", formatCount(item.comments_count)] as [string, string]]
                      : []),
                  ]),
                  ...(item.excerpt ? ["", sanitizeMarkdownForRaycast(item.excerpt)] : []),
                ].join("\n");

                return (
                  <List.Item
                    key={item.article_id}
                    title={item.title}
                    subtitle={!showDetail ? item.author : undefined}
                    icon={{ source: Icon.Book, tintColor: Color.Blue }}
                    accessories={item.published_at ? [{ text: formatDisplayDate(item.published_at) }] : undefined}
                    detail={<List.Item.Detail markdown={detailMd} />}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Article">
                          <Action.Push
                            title="Read Article"
                            icon={Icon.Book}
                            target={<NewsArticleView articleUrl={item.url} initialTitle={item.title} />}
                          />
                          <Action.OpenInBrowser title="Open Article in Browser" url={item.url} />
                          <Action.CopyToClipboard
                            title="Copy Article URL"
                            content={item.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        {renderFilterAndPaginationActions()}
                        <ExtensionActionSection
                          onRefresh={revalidate}
                          onSessionChanged={refreshAll}
                          webUrl={SITE_ORIGIN}
                        />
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
