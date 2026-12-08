import { useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ExtensionActionSection } from "./components/CommonActions";
import { ForumThreadsView } from "./components/ForumThreadsView";
import { JumpToPageForm } from "./components/ThreadForms";
import { ThreadReaderView } from "./components/ThreadReaderView";
import { UserProfileView } from "./components/UserProfileView";
import { getCachedCategories } from "./lib/cache";
import { type WhatsNewResult, type WhatsNewSource, mippedClient } from "./lib/client";
import { MippedError, getErrorDescription } from "./lib/errors";
import { useScopedRequestState, useSessionVersion } from "./lib/hooks";
import { formatDisplayDate, formatRelativeAge, modShortcut, truncateText } from "./lib/markdown";
import type { ForumCategory, SearchItem, TagSummary } from "./lib/types";
import { FORUM_BASE, parseThreadRefInput } from "./lib/urls";

type BrowseMode =
  | "categories"
  | "whats-new:posts"
  | "whats-new:latest"
  | "whats-new:latest_activity"
  | "whats-new:watched_threads"
  | "whats-new:watched_forums"
  | "tags";

function TagResultsView({ tag, slug, url }: TagSummary) {
  const [page, setPage] = useState(1);
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${slug}|${page}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      tagSlug: string,
      pg: number,
      ver: number,
    ): Promise<{ key: string; items: SearchItem[]; totalPages: number }> => {
      const key = `${tagSlug}|${pg}|${ver}`;
      activeFetchKeyRef.current = key;
      const res = await mippedClient.getTagResults(tagSlug, pg, abortable.current?.signal);
      return { key, items: res.items, totalPages: res.total_pages };
    },
    [slug, page, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: `Failed to Load Tag "${tag}"`,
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
  const effectiveLoading = isKeyLoading(true);

  return (
    <List
      isLoading={effectiveLoading}
      navigationTitle={`Tag: ${tag} (Page ${page}/${totalPages})`}
      searchBarPlaceholder={`Filter threads tagged "${tag}"...`}
    >
      {activeError && items.length === 0 ? (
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
      ) : items.length === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Tag}
          title="No Tagged Threads Found"
          description={`No threads were found under tag "${tag}".`}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Tag in Browser" url={url} />
              <ExtensionActionSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`Tag: ${tag}`} subtitle={`Page ${page} of ${totalPages}`}>
          {items.map((item, idx) => {
            const title = item.prefix ? `[${item.prefix}] ${item.title}` : item.title;
            return (
              <List.Item
                key={`tagres-${item.post_id ?? item.thread_id ?? item.url}-${idx}`}
                icon={Icon.TextDocument}
                title={truncateText(title, 82).text}
                subtitle={item.forum || item.author}
                accessories={item.created_at ? [{ text: formatDisplayDate(item.created_at) }] : undefined}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Thread">
                      <Action.Push
                        title="Read Thread"
                        icon={Icon.Book}
                        target={
                          <ThreadReaderView threadRef={item.url} focusPostId={item.post_id} titleHint={item.title} />
                        }
                      />
                      <Action.OpenInBrowser title="Open in Browser" url={item.url} />
                      <Action.CopyToClipboard
                        title="Copy URL"
                        content={item.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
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
                            <JumpToPageForm currentPage={page} totalPages={totalPages} onJump={(t) => setPage(t)} />
                          }
                        />
                      )}
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

interface BrowsePayload {
  key: string;
  categories?: ForumCategory[];
  whatsNew?: WhatsNewResult;
  tags?: TagSummary[];
}

export default function BrowseForumsCommand() {
  const [mode, setMode] = useState<BrowseMode>("categories");
  const [page, setPage] = useState(1);
  const [forceEpoch, setForceEpoch] = useState(0);
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const cachedCategories = useMemo(() => getCachedCategories(), []);
  const requestKey = `${mode}|${page}|${sessionVersion}|${forceEpoch}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (activeMode: BrowseMode, pg: number, ver: number, refreshNonce: number): Promise<BrowsePayload> => {
      const key = `${activeMode}|${pg}|${ver}|${refreshNonce}`;
      activeFetchKeyRef.current = key;
      const signal = abortable.current?.signal;

      if (activeMode === "categories") {
        const res = await mippedClient.listCategories(refreshNonce > 0, signal);
        return { key, categories: res.items };
      }
      if (activeMode === "tags") {
        const tags = await mippedClient.listTags(signal);
        return { key, tags };
      }
      const source = activeMode.slice("whats-new:".length) as WhatsNewSource;
      const whatsNew = await mippedClient.getWhatsNew(source, pg, signal);
      return { key, whatsNew };
    },
    [mode, page, sessionVersion, forceEpoch],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Mipped Forums",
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

  const categories = mode === "categories" ? (activeData?.categories ?? cachedCategories?.data ?? []) : [];
  const isShowingCachedCategories =
    mode === "categories" && !activeData?.categories && Boolean(cachedCategories?.data.length);

  const whatsNew = mode.startsWith("whats-new:") ? activeData?.whatsNew : undefined;
  const tags = mode === "tags" ? (activeData?.tags ?? []) : [];

  const groupedCategories = useMemo(() => {
    const groups = new Map<string, ForumCategory[]>();
    for (const cat of categories) {
      const groupName = cat.parent_category || "Forums";
      const list = groups.get(groupName) ?? [];
      list.push(cat);
      groups.set(groupName, list);
    }
    return Array.from(groups.entries());
  }, [categories]);

  const effectiveLoading = isKeyLoading(true) && !isShowingCachedCategories;
  const isAuthError = activeError instanceof MippedError && activeError.code === "AUTH_REQUIRED";

  const handleForceRefresh = () => {
    if (mode === "categories") {
      setForceEpoch((n) => n + 1);
    } else {
      revalidate();
    }
  };

  const hasData =
    categories.length > 0 ||
    tags.length > 0 ||
    Boolean(whatsNew?.threads?.length) ||
    Boolean(whatsNew?.activity?.length) ||
    Boolean(whatsNew?.forums?.length);

  const totalPages = whatsNew?.total_pages ?? 1;
  const supportsPagination =
    mode === "whats-new:posts" || mode === "whats-new:latest" || mode === "whats-new:watched_threads";

  function renderWhatsNewPagination() {
    if (!supportsPagination || totalPages <= 1) return null;
    return (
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
        <Action.Push
          title="Jump to Page"
          icon={Icon.Hashtag}
          shortcut={modShortcut(["shift"], "g")}
          target={<JumpToPageForm currentPage={page} totalPages={totalPages} onJump={(t) => setPage(t)} />}
        />
      </ActionPanel.Section>
    );
  }

  return (
    <List
      isLoading={effectiveLoading}
      searchBarPlaceholder={
        mode === "categories"
          ? "Filter Mipped categories and subforums..."
          : mode === "tags"
            ? "Filter popular Mipped tags..."
            : "Filter feed items..."
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Browse Mode"
          value={mode}
          onChange={(val) => {
            setMode(val as BrowseMode);
            setPage(1);
          }}
        >
          <List.Dropdown.Section title="Directory">
            <List.Dropdown.Item title="Forum Categories" value="categories" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="What's New">
            <List.Dropdown.Item title="What's New: New Posts" value="whats-new:posts" />
            <List.Dropdown.Item title="What's New: Latest Threads" value="whats-new:latest" />
            <List.Dropdown.Item title="What's New: Latest Activity" value="whats-new:latest_activity" />
            <List.Dropdown.Item title="Watched Threads" value="whats-new:watched_threads" />
            <List.Dropdown.Item title="Watched Forums" value="whats-new:watched_forums" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Discovery">
            <List.Dropdown.Item title="Popular Tags" value="tags" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {activeError && !hasData ? (
        <List.EmptyView
          icon={isAuthError ? Icon.Lock : Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={handleForceRefresh}
                primaryRefresh={!isAuthError}
                promoteCookies={isAuthError}
              />
            </ActionPanel>
          }
        />
      ) : !hasData && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="Nothing to Show"
          description="No items were returned for this Mipped view."
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={handleForceRefresh} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {mode === "categories" &&
            groupedCategories.map(([groupName, groupForums], gIdx) => (
              <List.Section
                key={`catgroup-${groupName}-${gIdx}`}
                title={groupName}
                subtitle={
                  gIdx === 0 && isShowingCachedCategories && cachedCategories
                    ? `${groupForums.length} forums · cached ${formatRelativeAge(cachedCategories.updatedAt)}`
                    : `${groupForums.length} forums`
                }
              >
                {groupForums.map((forum, idx) => (
                  <List.Item
                    key={`cat-${forum.node_id}-${forum.slug}-${idx}`}
                    icon={
                      forum.is_subforum
                        ? { source: Icon.Folder, tintColor: Color.SecondaryText }
                        : { source: Icon.Folder, tintColor: Color.Orange }
                    }
                    title={forum.is_subforum ? `↳ ${forum.title}` : forum.title}
                    subtitle={forum.parent_forum || forum.latest_thread}
                    keywords={[forum.slug, forum.parent_category || "", forum.parent_forum || ""]}
                    accessories={[
                      ...(forum.unread ? [{ tag: { value: "Unread", color: Color.Blue } }] : []),
                      ...(forum.threads ? [{ text: `${forum.threads} threads` }] : []),
                    ]}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Forum">
                          <Action.Push
                            title="Browse Threads"
                            icon={Icon.List}
                            target={<ForumThreadsView forumRef={forum.url} forumTitleHint={forum.title} />}
                          />
                          <Action.OpenInBrowser title="Open Forum in Browser" url={forum.url} />
                          <Action.CopyToClipboard
                            title="Copy Forum URL"
                            content={forum.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        <ExtensionActionSection onRefresh={handleForceRefresh} />
                      </ActionPanel>
                    }
                  />
                ))}
              </List.Section>
            ))}

          {whatsNew?.threads && whatsNew.threads.length > 0 && (
            <List.Section
              title={
                mode === "whats-new:watched_threads"
                  ? "Watched Threads"
                  : mode === "whats-new:latest"
                    ? "Latest Threads"
                    : "New Posts"
              }
              subtitle={`Page ${page} of ${totalPages} · ${whatsNew.threads.length} threads`}
            >
              {whatsNew.threads.map((thread, idx) => {
                const fullTitle = thread.prefix ? `[${thread.prefix}] ${thread.title}` : thread.title;
                return (
                  <List.Item
                    key={`wn-thread-${thread.thread_id}-${idx}`}
                    icon={
                      thread.locked
                        ? { source: Icon.Lock, tintColor: Color.SecondaryText }
                        : thread.unread
                          ? { source: Icon.Dot, tintColor: Color.Blue }
                          : Icon.TextDocument
                    }
                    title={truncateText(fullTitle, 80).text}
                    subtitle={thread.forum || (thread.author ? `by ${thread.author}` : undefined)}
                    accessories={[
                      ...(thread.replies
                        ? [{ tag: { value: `${thread.replies} replies`, color: Color.SecondaryText } }]
                        : []),
                      ...(thread.last_post_at ? [{ text: formatDisplayDate(thread.last_post_at) }] : []),
                    ]}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Thread">
                          <Action.Push
                            title="Read Thread"
                            icon={Icon.Book}
                            target={<ThreadReaderView threadRef={thread.url} titleHint={thread.title} />}
                          />
                          <Action.OpenInBrowser title="Open Thread in Browser" url={thread.url} />
                          {thread.last_page > 1 && (
                            <Action.Push
                              title={`Jump to Last Page (${thread.last_page})`}
                              icon={Icon.ArrowRightCircle}
                              shortcut={modShortcut(["shift"], "l")}
                              target={
                                <ThreadReaderView
                                  threadRef={thread.url}
                                  initialPage={thread.last_page}
                                  titleHint={thread.title}
                                />
                              }
                            />
                          )}
                          {thread.author_id && (
                            <Action.Push
                              title="Inspect Author Profile"
                              icon={Icon.Person}
                              shortcut={modShortcut(["shift"], "u")}
                              target={<UserProfileView userRef={thread.author_id} usernameHint={thread.author} />}
                            />
                          )}
                          <Action.CopyToClipboard
                            title="Copy Thread URL"
                            content={thread.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        {renderWhatsNewPagination()}
                        <ExtensionActionSection onRefresh={handleForceRefresh} />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {whatsNew?.activity && whatsNew.activity.length > 0 && (
            <List.Section title="Latest Activity" subtitle={`${whatsNew.activity.length} events`}>
              {whatsNew.activity.map((item, idx) => {
                const parsedLink = item.url ? parseThreadRefInput(item.url) : null;
                return (
                  <List.Item
                    key={`wn-act-${item.url ?? item.text.slice(0, 24)}-${idx}`}
                    icon={Icon.Bolt}
                    title={truncateText(item.text, 88).text}
                    subtitle={item.actor}
                    accessories={item.created_at ? [{ text: formatDisplayDate(item.created_at) }] : undefined}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Activity">
                          {parsedLink && item.url ? (
                            <Action.Push
                              title="Open in Thread Reader"
                              icon={Icon.Book}
                              target={
                                <ThreadReaderView
                                  threadRef={item.url}
                                  initialPage={parsedLink.page}
                                  focusPostId={parsedLink.postId}
                                />
                              }
                            />
                          ) : null}
                          <Action.OpenInBrowser title="Open in Browser" url={item.url || FORUM_BASE} />
                          {item.url && (
                            <Action.CopyToClipboard
                              title="Copy URL"
                              content={item.url}
                              shortcut={Keyboard.Shortcut.Common.Copy}
                            />
                          )}
                        </ActionPanel.Section>
                        <ExtensionActionSection onRefresh={handleForceRefresh} />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {whatsNew?.forums && whatsNew.forums.length > 0 && (
            <List.Section title="Watched Forums" subtitle={`${whatsNew.forums.length} forums`}>
              {whatsNew.forums.map((forum, idx) => (
                <List.Item
                  key={`wf-${forum.node_id}-${idx}`}
                  icon={{ source: Icon.Folder, tintColor: Color.Orange }}
                  title={forum.title}
                  subtitle={forum.latest_thread}
                  accessories={forum.threads ? [{ text: `${forum.threads} threads` }] : undefined}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Forum">
                        <Action.Push
                          title="Browse Threads"
                          icon={Icon.List}
                          target={<ForumThreadsView forumRef={forum.url} forumTitleHint={forum.title} />}
                        />
                        <Action.OpenInBrowser title="Open Forum in Browser" url={forum.url} />
                        <Action.CopyToClipboard
                          title="Copy Forum URL"
                          content={forum.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <ExtensionActionSection onRefresh={handleForceRefresh} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {mode === "tags" && tags.length > 0 && (
            <List.Section title="Popular Tags" subtitle={`${tags.length} tags`}>
              {tags.map((tag, idx) => (
                <List.Item
                  key={`tag-${tag.slug}-${idx}`}
                  icon={{ source: Icon.Tag, tintColor: Color.Orange }}
                  title={tag.tag}
                  subtitle={tag.slug}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Tag">
                        <Action.Push
                          title="Browse Tagged Threads"
                          icon={Icon.List}
                          target={<TagResultsView tag={tag.tag} slug={tag.slug} url={tag.url} />}
                        />
                        <Action.OpenInBrowser title="Open Tag in Browser" url={tag.url} />
                        <Action.CopyToClipboard
                          title="Copy Tag URL"
                          content={tag.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <ExtensionActionSection onRefresh={handleForceRefresh} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
