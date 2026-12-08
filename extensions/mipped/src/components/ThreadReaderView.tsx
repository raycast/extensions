import { useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { recordRecentThread } from "../lib/cache";
import { type ThreadPageBundle, mippedClient } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { useScopedRequestState, useSessionVersion } from "../lib/hooks";
import {
  buildKeyValueTable,
  buildMarkdownTable,
  escapeMarkdownLinkLabel,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "../lib/markdown";
import { parseThreadPage } from "../lib/parser";
import type { ForumPost, SpoilersMode, ThreadInfo, ThreadPoll } from "../lib/types";
import { FORUM_BASE, buildThreadPageUrl, normalizeThreadRef } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";
import { BookmarkPostForm, JumpToPageForm, PollVoteForm, ReplyThreadForm } from "./ThreadForms";
import { UserProfileView } from "./UserProfileView";

function nextSpoilersMode(mode: SpoilersMode): SpoilersMode {
  if (mode === "summary") return "expand";
  if (mode === "expand") return "none";
  return "summary";
}

function spoilersModeLabel(mode: SpoilersMode): string {
  if (mode === "expand") return "Expand All";
  if (mode === "none") return "Hide Spoilers";
  return "Summary";
}

function buildPostMarkdown(post: ForumPost, includeAttachments = true): string {
  const parts: string[] = [];
  const heading = [
    post.number ? `${post.number} · ` : "",
    escapeMarkdownText(post.author),
    post.created_at ? ` · ${escapeMarkdownText(formatDisplayDate(post.created_at))}` : "",
  ].join("");
  parts.push(`### ${heading}`);

  if (post.text) {
    parts.push(post.text);
  } else {
    parts.push("_No text content in this post._");
  }

  if (post.reactions) {
    parts.push(`**Reactions:** ${escapeMarkdownText(post.reactions)}`);
  }

  if (includeAttachments && post.attachments && post.attachments.length > 0) {
    const rows = post.attachments.map((att, idx) => [
      String(idx + 1),
      `[${escapeMarkdownLinkLabel(att.name || `Attachment ${idx + 1}`)}](${att.url})`,
    ]);
    parts.push("### Attachments\n\n" + buildMarkdownTable(["#", "File"], rows));
  }

  return sanitizeMarkdownForRaycast(parts.join("\n\n"));
}

function buildPollMarkdown(poll: ThreadPoll): string {
  const rows = poll.options.map((opt) => [
    escapeMarkdownText(opt.text),
    escapeMarkdownText(opt.votes || "0"),
    escapeMarkdownText(opt.percent || ""),
  ]);
  const parts = [`### Poll: ${escapeMarkdownText(poll.question)}`];
  if (poll.total_votes) {
    parts.push(`*${escapeMarkdownText(poll.total_votes)}*`);
  }
  parts.push(buildMarkdownTable(["Option", "Votes", "Share"], rows));
  if (poll.can_vote) {
    parts.push("*Voting is open on this poll.*");
  }
  return sanitizeMarkdownForRaycast(parts.join("\n\n"));
}

export function PostFullDetailView({
  post,
  threadInfo,
  onMutated,
}: {
  post: ForumPost;
  threadInfo: ThreadInfo;
  onMutated?: () => void;
}) {
  const md = buildPostMarkdown(post, true);

  async function handleLikePost() {
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending Reaction..." });
      const res = await mippedClient.reactPost(post.post_id, 1);
      toast.style = Toast.Style.Success;
      toast.title = res.reaction_state ? "Post Liked" : "Reaction Removed";
      onMutated?.();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  return (
    <Detail
      navigationTitle={`${post.number || `#${post.post_id}`} — ${post.author}`}
      markdown={md}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Author" text={post.author} />
          {post.number && <Detail.Metadata.Label title="Post Number" text={post.number} />}
          <Detail.Metadata.Label title="Post ID" text={String(post.post_id)} />
          {post.created_at && <Detail.Metadata.Label title="Posted" text={formatDisplayDate(post.created_at)} />}
          {post.edited_at && <Detail.Metadata.Label title="Edited" text={formatDisplayDate(post.edited_at)} />}
          {post.author_stats && (
            <>
              <Detail.Metadata.Separator />
              {post.author_stats.messages !== undefined && (
                <Detail.Metadata.Label title="Author Messages" text={formatCount(post.author_stats.messages)} />
              )}
              {post.author_stats.reactions !== undefined && (
                <Detail.Metadata.Label title="Author Reactions" text={formatCount(post.author_stats.reactions)} />
              )}
              {post.author_stats.reputation !== undefined && (
                <Detail.Metadata.Label title="Author Reputation" text={formatCount(post.author_stats.reputation)} />
              )}
              {post.author_stats.days !== undefined && (
                <Detail.Metadata.Label title="Days Registered" text={formatCount(post.author_stats.days)} />
              )}
            </>
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Post">
            <Action.OpenInBrowser title="Open Post in Browser" url={post.permalink} />
            <Action.CopyToClipboard
              title="Copy Post URL"
              content={post.permalink}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard title="Copy Post Text" content={post.text} />
            {post.author_id && (
              <Action.Push
                title="Inspect Author Profile"
                icon={Icon.Person}
                shortcut={modShortcut(["shift"], "u")}
                target={<UserProfileView userRef={post.author_id} usernameHint={post.author} />}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Forum Actions">
            {!threadInfo.is_locked && (
              <Action.Push
                title="Quote & Reply"
                icon={Icon.Reply}
                shortcut={modShortcut(["shift"], "q")}
                target={
                  <ReplyThreadForm
                    threadRef={threadInfo.url || threadInfo.thread_id}
                    threadTitle={threadInfo.title}
                    quotePost={{
                      postId: post.post_id,
                      author: post.author,
                      authorId: post.author_id,
                      text: post.text,
                    }}
                    onReplied={onMutated}
                  />
                }
              />
            )}
            <Action
              title="Like Post"
              icon={Icon.Heart}
              shortcut={modShortcut(["shift"], "e")}
              onAction={() => void handleLikePost()}
            />
            <Action.Push
              title="Bookmark Post"
              icon={Icon.Bookmark}
              shortcut={modShortcut(["shift"], "b")}
              target={
                <BookmarkPostForm
                  postId={post.post_id}
                  postPreview={truncateText(`${post.author}: ${post.text}`, 200).text}
                  onSaved={onMutated}
                />
              }
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export interface ThreadReaderViewProps {
  threadRef: string | number;
  initialPage?: number;
  focusPostId?: number;
  titleHint?: string;
  /** Set true ONLY when rendered as the top-level view of a command (omits root navigationTitle). */
  isRoot?: boolean;
}

export function ThreadReaderView({
  threadRef,
  initialPage,
  focusPostId,
  titleHint,
  isRoot = false,
}: ThreadReaderViewProps) {
  const initialPageResolved = useMemo<number | undefined>(() => {
    if (initialPage !== undefined && initialPage >= 1) return initialPage;
    try {
      return normalizeThreadRef(threadRef).page;
    } catch {
      return undefined;
    }
  }, [threadRef, initialPage]);

  const [pageMode, setPageMode] = useState<{ kind: "initial" } | { kind: "page"; page: number } | { kind: "latest" }>(
    () => (initialPageResolved !== undefined ? { kind: "page", page: initialPageResolved } : { kind: "initial" }),
  );
  const [spoilersMode, setSpoilersMode] = useState<SpoilersMode>(() => mippedClient.getDefaultSpoilersMode());
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);
  const resolvedThreadRef = useRef<{ forRef: string; url: string } | null>(null);

  const pageKey = pageMode.kind === "page" ? `p:${pageMode.page}` : pageMode.kind === "latest" ? "latest" : "initial";
  const requestKey = `${String(threadRef)}|${pageKey}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (ref: string | number, modeKey: string, ver: number): Promise<{ key: string; bundle: ThreadPageBundle }> => {
      const refStr = String(ref);
      const key = `${refStr}|${modeKey}|${ver}`;
      activeFetchKeyRef.current = key;
      const pageArg = modeKey.startsWith("p:") ? Number(modeKey.slice(2)) : undefined;
      const latestArg = modeKey === "latest";
      const canonicalRef =
        modeKey !== "initial" && resolvedThreadRef.current?.forRef === refStr ? resolvedThreadRef.current.url : ref;
      const bundle = await mippedClient.fetchThreadPage({
        threadRef: canonicalRef,
        ...(pageArg !== undefined ? { page: pageArg } : {}),
        ...(latestArg ? { latest: true } : {}),
        spoilersMode: mippedClient.getDefaultSpoilersMode(),
        signal: abortable.current?.signal,
      });
      if (bundle.info.url.includes("/threads/")) {
        resolvedThreadRef.current = { forRef: refStr, url: bundle.info.url };
      }
      return { key, bundle };
    },
    [threadRef, pageKey, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Thread",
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

  // Instant spoiler toggling without refetching network HTML
  const parsedView = useMemo(() => {
    if (!activeData?.bundle) return null;
    return parseThreadPage(activeData.bundle.html, activeData.bundle.finalUrl, {
      includeQuotes: true,
      includeAuthorStats: true,
      spoilersMode,
      maxPostLength: 0,
    });
  }, [activeData, spoilersMode]);

  const info = parsedView?.info;
  const posts = parsedView?.posts ?? [];
  const currentPage = info?.current_page ?? (pageMode.kind === "page" ? pageMode.page : 1);
  const totalPages = info?.total_pages ?? 1;
  const effectiveLoading = isKeyLoading(true);

  useEffect(() => {
    if (info && info.thread_id > 0 && info.title) {
      const forumName = info.breadcrumbs.length > 0 ? info.breadcrumbs[info.breadcrumbs.length - 1] : undefined;
      recordRecentThread({
        thread_id: info.thread_id,
        title: info.title,
        prefix: info.prefix,
        forum: forumName,
        url: info.url,
      });
    }
  }, [info]);

  const selectedItemId = useMemo(() => {
    if (!focusPostId || posts.length === 0) return undefined;
    const matchIdx = posts.findIndex((p) => p.post_id === focusPostId);
    return matchIdx >= 0 ? `post-${posts[matchIdx].post_id}-${matchIdx}` : undefined;
  }, [focusPostId, posts]);

  const threadDisplayTitle = info
    ? info.prefix
      ? `[${info.prefix}] ${info.title}`
      : info.title
    : titleHint || `Thread ${String(threadRef)}`;

  const canonicalThreadUrl = info?.url || FORUM_BASE;
  const currentPageUrl = info ? buildThreadPageUrl(info.url, currentPage) : canonicalThreadUrl;

  async function handleLikePost(post: ForumPost) {
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending Reaction..." });
      const res = await mippedClient.reactPost(post.post_id, 1);
      toast.style = Toast.Style.Success;
      toast.title = res.reaction_state ? "Post Liked" : "Reaction Removed";
      revalidate();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  async function handleToggleWatch() {
    if (!info) return;
    const stop = info.is_watched;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: stop ? "Unwatching Thread..." : "Watching Thread...",
      });
      await mippedClient.watchTarget("thread", info.url || info.thread_id, stop);
      toast.style = Toast.Style.Success;
      toast.title = stop ? "Thread Unwatched" : "Watching Thread";
      revalidate();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  function handleCycleSpoilers() {
    const next = nextSpoilersMode(spoilersMode);
    setSpoilersMode(next);
    void showToast({
      style: Toast.Style.Success,
      title: `Spoilers: ${spoilersModeLabel(next)}`,
    });
  }

  function renderNavigationActions() {
    return (
      <ActionPanel.Section title="Navigation">
        {currentPage < totalPages && (
          <Action
            title="Next Page"
            icon={Icon.ArrowRight}
            shortcut={modShortcut(["shift"], "arrowRight")}
            onAction={() => setPageMode({ kind: "page", page: Math.min(totalPages, currentPage + 1) })}
          />
        )}
        {currentPage > 1 && (
          <Action
            title="Previous Page"
            icon={Icon.ArrowLeft}
            shortcut={modShortcut(["shift"], "arrowLeft")}
            onAction={() => setPageMode({ kind: "page", page: Math.max(1, currentPage - 1) })}
          />
        )}
        {totalPages > 1 && (
          <Action.Push
            title="Jump to Page"
            icon={Icon.Hashtag}
            shortcut={modShortcut(["shift"], "g")}
            target={
              <JumpToPageForm
                currentPage={currentPage}
                totalPages={totalPages}
                onJump={(target) => setPageMode({ kind: "page", page: target })}
              />
            }
          />
        )}
        {currentPage < totalPages && (
          <Action
            title="Jump to Last Page"
            icon={Icon.ArrowRightCircle}
            shortcut={modShortcut(["shift"], "l")}
            onAction={() => setPageMode({ kind: "latest" })}
          />
        )}
        <Action
          title={`Spoilers: ${spoilersModeLabel(spoilersMode)} (Cycle)`}
          icon={Icon.Eye}
          shortcut={modShortcut(["shift"], "s")}
          onAction={handleCycleSpoilers}
        />
      </ActionPanel.Section>
    );
  }

  const navTitleProp = isRoot
    ? {}
    : { navigationTitle: `${truncateText(threadDisplayTitle, 44).text} (${currentPage}/${totalPages})` };

  const statusParts: string[] = [
    `Page ${currentPage} of ${totalPages}`,
    `Spoilers: ${spoilersModeLabel(spoilersMode)}`,
  ];
  if (info?.is_locked) statusParts.push("Locked");
  if (info?.is_watched) statusParts.push("Watching");

  const hasItems = posts.length > 0 || Boolean(info?.poll);

  return (
    <List
      isLoading={effectiveLoading}
      {...navTitleProp}
      selectedItemId={selectedItemId}
      searchBarPlaceholder="Filter posts on this page..."
      isShowingDetail={hasItems}
    >
      {activeError && !hasItems ? (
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
      ) : !hasItems && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Document}
          title="No Posts Found"
          description="This thread page returned no visible posts."
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {info?.poll && (
            <List.Section
              title="Thread Poll"
              subtitle={info.poll.total_votes || (info.poll.can_vote ? "Open" : "Closed")}
            >
              <List.Item
                key="thread-poll-0"
                icon={{ source: Icon.BarChart, tintColor: Color.Orange }}
                title={info.poll.question}
                accessories={[
                  {
                    tag: {
                      value: info.poll.can_vote ? "Open Poll" : "Poll Results",
                      color: info.poll.can_vote ? Color.Green : Color.SecondaryText,
                    },
                  },
                ]}
                detail={<List.Item.Detail markdown={buildPollMarkdown(info.poll)} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Poll">
                      <Action.OpenInBrowser title="Open Thread in Browser" url={currentPageUrl} />
                      <Action.CopyToClipboard
                        title="Copy Thread URL"
                        content={canonicalThreadUrl}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      {info.poll.can_vote && (
                        <Action.Push
                          title="Vote in Poll"
                          icon={Icon.CheckCircle}
                          shortcut={modShortcut(["shift"], "v")}
                          target={
                            <PollVoteForm
                              threadRef={info.url || info.thread_id}
                              poll={info.poll}
                              onVoted={revalidate}
                            />
                          }
                        />
                      )}
                    </ActionPanel.Section>
                    {renderNavigationActions()}
                    <ExtensionActionSection onRefresh={revalidate} />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          <List.Section title={truncateText(threadDisplayTitle, 72).text} subtitle={statusParts.join(" · ")}>
            {posts.map((post, idx) => {
              const itemId = `post-${post.post_id}-${idx}`;
              const cleanPreview = truncateText(post.text.replace(/\s+/g, " "), 72).text || "(Media / Empty post)";
              const hasLockedHide = post.hides?.some((h) => h.status !== "unlocked");
              const hasUnlockedHide = post.hides?.some((h) => h.status === "unlocked");

              const authorStatsTable = post.author_stats
                ? buildKeyValueTable(
                    [
                      ...(post.author_stats.messages !== undefined
                        ? [["Messages", formatCount(post.author_stats.messages)] as [string, string]]
                        : []),
                      ...(post.author_stats.reactions !== undefined
                        ? [["Reactions", formatCount(post.author_stats.reactions)] as [string, string]]
                        : []),
                      ...(post.author_stats.reputation !== undefined
                        ? [["Reputation", formatCount(post.author_stats.reputation)] as [string, string]]
                        : []),
                    ],
                    "Author Stat",
                    "Value",
                  )
                : "";

              const detailMd = sanitizeMarkdownForRaycast(
                [buildPostMarkdown(post, true), authorStatsTable].filter(Boolean).join("\n\n"),
              );

              return (
                <List.Item
                  key={itemId}
                  id={itemId}
                  icon={focusPostId === post.post_id ? { source: Icon.Pin, tintColor: Color.Orange } : Icon.Message}
                  title={post.author}
                  subtitle={cleanPreview}
                  accessories={[
                    ...(hasUnlockedHide ? [{ tag: { value: "Hide Open", color: Color.Green } }] : []),
                    ...(hasLockedHide ? [{ tag: { value: "Hide Locked", color: Color.Orange } }] : []),
                    ...(post.number ? [{ tag: { value: post.number, color: Color.SecondaryText } }] : []),
                    ...(post.created_at ? [{ text: formatDisplayDate(post.created_at) }] : []),
                  ]}
                  detail={
                    <List.Item.Detail
                      markdown={detailMd}
                      metadata={
                        <List.Item.Detail.Metadata>
                          <List.Item.Detail.Metadata.Label title="Author" text={post.author} />
                          {post.number && <List.Item.Detail.Metadata.Label title="Post" text={post.number} />}
                          {post.created_at && (
                            <List.Item.Detail.Metadata.Label title="Posted" text={formatDisplayDate(post.created_at)} />
                          )}
                          {post.edited_at && (
                            <List.Item.Detail.Metadata.Label title="Edited" text={formatDisplayDate(post.edited_at)} />
                          )}
                          {post.reactions && (
                            <List.Item.Detail.Metadata.Label title="Reactions" text={post.reactions} />
                          )}
                          {info?.breadcrumbs && info.breadcrumbs.length > 0 && (
                            <List.Item.Detail.Metadata.Label
                              title="Forum"
                              text={info.breadcrumbs[info.breadcrumbs.length - 1]}
                            />
                          )}
                        </List.Item.Detail.Metadata>
                      }
                    />
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Post">
                        {info && (
                          <Action.Push
                            title="Read Full Post"
                            icon={Icon.Eye}
                            target={<PostFullDetailView post={post} threadInfo={info} onMutated={revalidate} />}
                          />
                        )}
                        <Action.OpenInBrowser title="Open Post in Browser" url={post.permalink} />
                        {post.author_id && (
                          <Action.Push
                            title="Inspect Author Profile"
                            icon={Icon.Person}
                            shortcut={modShortcut(["shift"], "u")}
                            target={<UserProfileView userRef={post.author_id} usernameHint={post.author} />}
                          />
                        )}
                        <Action.CopyToClipboard
                          title="Copy Post URL"
                          content={post.permalink}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action.CopyToClipboard title="Copy Thread URL" content={currentPageUrl} />
                        <Action.CopyToClipboard title="Copy Post Text" content={post.text} />
                      </ActionPanel.Section>
                      {info && (
                        <ActionPanel.Section title="Forum Actions">
                          {!info.is_locked && (
                            <>
                              <Action.Push
                                title="Reply to Thread"
                                icon={Icon.SpeechBubble}
                                shortcut={modShortcut(["shift"], "n")}
                                target={
                                  <ReplyThreadForm
                                    threadRef={info.url || info.thread_id}
                                    threadTitle={info.title}
                                    onReplied={() => {
                                      setPageMode({ kind: "latest" });
                                      revalidate();
                                    }}
                                  />
                                }
                              />
                              <Action.Push
                                title="Quote & Reply"
                                icon={Icon.Reply}
                                shortcut={modShortcut(["shift"], "q")}
                                target={
                                  <ReplyThreadForm
                                    threadRef={info.url || info.thread_id}
                                    threadTitle={info.title}
                                    quotePost={{
                                      postId: post.post_id,
                                      author: post.author,
                                      authorId: post.author_id,
                                      text: post.text,
                                    }}
                                    onReplied={() => {
                                      setPageMode({ kind: "latest" });
                                      revalidate();
                                    }}
                                  />
                                }
                              />
                            </>
                          )}
                          <Action
                            title="Like Post"
                            icon={Icon.Heart}
                            shortcut={modShortcut(["shift"], "e")}
                            onAction={() => void handleLikePost(post)}
                          />
                          <Action.Push
                            title="Bookmark Post"
                            icon={Icon.Bookmark}
                            shortcut={modShortcut(["shift"], "b")}
                            target={
                              <BookmarkPostForm
                                postId={post.post_id}
                                postPreview={truncateText(`${post.author}: ${post.text}`, 200).text}
                              />
                            }
                          />
                          <Action
                            title={info.is_watched ? "Unwatch Thread" : "Watch Thread"}
                            icon={info.is_watched ? Icon.EyeDisabled : Icon.Bell}
                            shortcut={modShortcut(["shift"], "w")}
                            onAction={() => void handleToggleWatch()}
                          />
                        </ActionPanel.Section>
                      )}
                      {renderNavigationActions()}
                      <ExtensionActionSection onRefresh={revalidate} />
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
