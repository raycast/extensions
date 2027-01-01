import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { fourPda } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { useScopedRequestState } from "../lib/hooks";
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
import type { ExtensionPreferences, ForumPost, SpoilerMode } from "../lib/types";
import { buildTopicPageUrl } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";
import { JumpToPageForm, ReplyPostForm, ReputationForm } from "./TopicForms";
import { UserProfileView } from "./UserProfileView";

function nextSpoilerMode(current: SpoilerMode): SpoilerMode {
  if (current === "summary") return "expand";
  if (current === "expand") return "none";
  return "summary";
}

function formatSpoilerLabel(mode: SpoilerMode): string {
  if (mode === "expand") return "Expanded";
  if (mode === "none") return "Hidden";
  return "Summary";
}

function buildPostMarkdown(post: ForumPost, includeHeading = true): string {
  const blocks: string[] = [];
  if (includeHeading) {
    const numLabel = post.post_number ? `#${post.post_number}` : `Post #${post.post_id}`;
    const header = post.is_pinned_header ? `Pinned Header (${numLabel})` : `${numLabel} · ${post.author}`;
    blocks.push(`## ${escapeMarkdownText(header)}`);
  }

  blocks.push(sanitizeMarkdownForRaycast(post.text || "_Empty post body_"));

  if (post.edit_notice) {
    blocks.push(`_${escapeMarkdownText(post.edit_notice)}_`);
  }

  if (post.spoilers && post.spoilers.length > 0) {
    blocks.push(
      "### Spoilers",
      buildMarkdownTable(
        ["Spoiler", "Length"],
        post.spoilers.slice(0, 12).map((s) => [escapeMarkdownText(s.title), `${formatCount(s.char_length)} chars`]),
      ),
    );
  }

  if (post.attachments && post.attachments.length > 0) {
    blocks.push(
      "### Attachments",
      buildMarkdownTable(
        ["File", "Size", "Downloads"],
        post.attachments
          .slice(0, 15)
          .map((att) => [
            `[${escapeMarkdownLinkLabel(att.filename)}](${att.url})`,
            att.size || "—",
            att.downloads !== undefined ? formatCount(att.downloads) : "—",
          ]),
      ),
    );
  }

  if (post.images && post.images.length > 0) {
    blocks.push(
      "### Images",
      buildMarkdownTable(
        ["Image", "Dimensions"],
        post.images
          .slice(0, 10)
          .map((img, i) => [
            `[${escapeMarkdownLinkLabel(img.alt || `Image ${i + 1}`)}](${img.url})`,
            img.width && img.height ? `${img.width}×${img.height}` : img.size_label || "—",
          ]),
      ),
    );
  }

  return blocks.join("\n\n");
}

interface PostDetailViewProps {
  post: ForumPost;
  topicId: number;
  topicTitle: string;
  onUpdated?: () => void;
}

/** Pushed full-width reader for a single 4PDA post or pinned header ("Шапка"). */
export function PostDetailView({ post, topicId, topicTitle, onUpdated }: PostDetailViewProps) {
  const numLabel = post.post_number ? `#${post.post_number}` : `#${post.post_id}`;
  const navTitle = post.is_pinned_header ? `Pinned Header · ${topicTitle}` : `Post ${numLabel} · ${post.author}`;
  const markdown = buildPostMarkdown(post, true);

  return (
    <Detail
      navigationTitle={navTitle}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Author" text={post.author} />
          {post.author_group && <Detail.Metadata.Label title="Group" text={post.author_group} />}
          <Detail.Metadata.Label title="Date" text={formatDisplayDate(post.date)} />
          <Detail.Metadata.Label title="Post ID" text={String(post.post_id)} />
          {post.karma !== undefined && (
            <Detail.Metadata.Label title="Post Karma" text={post.karma >= 0 ? `+${post.karma}` : String(post.karma)} />
          )}
          {post.author_info?.device_name && (
            <Detail.Metadata.Label title="Device" text={post.author_info.device_name} />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="4PDA Post" target={post.url} text="Open on 4pda.to" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Post">
            <Action.OpenInBrowser title="Open Post in Browser" url={post.url} />
            <Action.CopyToClipboard title="Copy Post URL" content={post.url} shortcut={Keyboard.Shortcut.Common.Copy} />
            {post.author_id && (
              <Action.Push
                title="Inspect Author Profile"
                icon={Icon.Person}
                shortcut={modShortcut(["shift"], "u")}
                target={<UserProfileView userId={post.author_id} initialUsername={post.author} />}
              />
            )}
            <Action.CopyToClipboard title="Copy Post Text" content={post.text} shortcut={modShortcut(["shift"], "b")} />
          </ActionPanel.Section>
          <ActionPanel.Section title="Participate">
            <Action.Push
              title="Quote & Reply"
              icon={Icon.Message}
              shortcut={modShortcut(["shift"], "q")}
              target={
                <ReplyPostForm topicId={topicId} topicTitle={topicTitle} quotePost={post} onReplied={onUpdated} />
              }
            />
            {post.author_id && (
              <Action.Push
                title="Change Author Reputation"
                icon={Icon.Star}
                target={
                  <ReputationForm
                    userId={post.author_id}
                    username={post.author}
                    postId={post.post_id}
                    onSubmitted={onUpdated}
                  />
                }
              />
            )}
          </ActionPanel.Section>
          <ExtensionActionSection webUrl={post.url} />
        </ActionPanel>
      }
    />
  );
}

interface TopicReaderViewProps {
  topicId: number;
  initialTitle?: string;
  initialPage?: number;
  initialPostId?: number;
}

/** Pushed paginated reader for any 4PDA forum topic with post details, spoilers toggle, and actions. */
export function TopicReaderView({ topicId, initialTitle, initialPage, initialPostId }: TopicReaderViewProps) {
  const defaultSpoilers = (getPreferenceValues<ExtensionPreferences>().defaultSpoilersMode as SpoilerMode) || "summary";
  const [page, setPage] = useState<number | undefined>(initialPage);
  const [targetPostId, setTargetPostId] = useState<number | undefined>(initialPostId);
  const [spoilersMode, setSpoilersMode] = useState<SpoilerMode>(defaultSpoilers);
  const [showDetail, setShowDetail] = useState(true);
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${topicId}|${page ?? "find"}|${targetPostId ?? ""}|${spoilersMode}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (tid: number, pg: number | undefined, pid: number | undefined, sp: SpoilerMode) => {
      const key = `${tid}|${pg ?? "find"}|${pid ?? ""}|${sp}`;
      activeFetchKeyRef.current = key;
      const result = await fourPda.getTopicPage({
        topicId: tid,
        page: pg,
        postId: pid,
        spoilers: sp,
        signal: abortable.current?.signal,
      });
      return { key, result };
    },
    [topicId, page, targetPostId, spoilersMode],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Topic",
      },
    },
  );

  const topic = data?.key === requestKey ? data.result : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const effectiveLoading = isKeyLoading(true);
  const activePage = topic?.page ?? page ?? 1;
  const totalPages = topic?.total_pages ?? 1;
  const title = topic?.title || initialTitle || `Topic #${topicId}`;
  const topicUrl = topic?.url || buildTopicPageUrl(topicId, activePage);

  const posts: ForumPost[] = [];
  if (topic) {
    if (topic.pinned_header && !topic.posts.some((p) => p.post_id === topic.pinned_header!.post_id)) {
      posts.push(topic.pinned_header);
    }
    posts.push(...topic.posts);
  }

  function goToPage(next: number) {
    setTargetPostId(undefined);
    setPage(Math.max(1, Math.min(totalPages, next)));
  }

  async function handleVoteKarma(post: ForumPost, vote: "up" | "down") {
    if (vote === "down") {
      const confirmed = await confirmAlert({
        title: `Downvote Post #${post.post_number ?? post.post_id}?`,
        message: `Cast a negative (-1) karma vote on ${post.author}'s post?`,
        primaryAction: {
          title: "Downvote (-1)",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!confirmed) return;
    }

    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: vote === "up" ? "Upvoting Post..." : "Downvoting Post...",
      });
      const res = await fourPda.votePostKarma(post.post_id, vote);
      if (!res.ok) {
        throw new Error(res.error || "4PDA rejected the karma vote.");
      }
      toast.style = Toast.Style.Success;
      toast.title = vote === "up" ? "Post Upvoted (+1)" : "Post Downvoted (-1)";
      revalidate();
    } catch (err) {
      const info = getErrorDescription(err);
      await showFailureToast(err, { title: info.title });
    }
  }

  async function handleAddFavorite() {
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Adding Topic to Favorites...",
      });
      const res = await fourPda.addFavorite({ topicId });
      if (!res.ok) {
        throw new Error(res.error || "Could not add topic to favorites.");
      }
      toast.style = Toast.Style.Success;
      toast.title = "Added to Favorites";
      toast.message = title;
      revalidate();
    } catch (err) {
      const info = getErrorDescription(err);
      await showFailureToast(err, { title: info.title });
    }
  }

  return (
    <List
      isLoading={effectiveLoading}
      navigationTitle={`${title} (${activePage}/${totalPages})`}
      isShowingDetail={showDetail && posts.length > 0}
      searchBarPlaceholder="Filter posts on this page..."
      selectedItemId={targetPostId ? String(targetPostId) : undefined}
    >
      {activeError && !topic ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!getErrorDescription(activeError).needsAuth}
                promoteAuthSetup={getErrorDescription(activeError).needsAuth}
                webUrl={topicUrl}
              />
            </ActionPanel>
          }
        />
      ) : posts.length === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Document}
          title="No Posts Found"
          description="This topic page did not contain any readable posts."
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh webUrl={topicUrl} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={`Page ${activePage} of ${totalPages}`}
          subtitle={`Spoilers: ${formatSpoilerLabel(spoilersMode)}${topic?.curator ? ` · Curator: ${topic.curator}` : ""}`}
        >
          {posts.map((post) => {
            const snippet = truncateText(post.text.replace(/\s+/g, " ").trim() || "(Media / Spoiler)", 80).text;
            const numTag = post.is_pinned_header
              ? "Header"
              : post.post_number
                ? `#${post.post_number}`
                : `#${post.post_id}`;
            const metaRows: Array<[string, string]> = [
              ["Author", escapeMarkdownText(post.author)],
              ["Date", escapeMarkdownText(formatDisplayDate(post.date))],
              ...(post.author_group ? [["Group", escapeMarkdownText(post.author_group)] as [string, string]] : []),
              ...(post.karma !== undefined
                ? [["Karma", post.karma >= 0 ? `+${post.karma}` : String(post.karma)] as [string, string]]
                : []),
            ];
            const detailMarkdown = [
              buildKeyValueTable(metaRows, "Post Info", numTag),
              "",
              buildPostMarkdown(post, false),
            ].join("\n");

            return (
              <List.Item
                key={post.post_id}
                id={String(post.post_id)}
                title={post.author}
                subtitle={snippet}
                icon={
                  post.is_pinned_header
                    ? { source: Icon.Pin, tintColor: Color.Blue }
                    : { source: Icon.Message, tintColor: Color.SecondaryText }
                }
                accessories={
                  !showDetail
                    ? [
                        ...(post.karma !== undefined && post.karma !== 0
                          ? [
                              {
                                tag: {
                                  value: post.karma > 0 ? `+${post.karma}` : String(post.karma),
                                  color: post.karma > 0 ? Color.Green : Color.Orange,
                                },
                              },
                            ]
                          : []),
                        { text: formatDisplayDate(post.date) },
                        { tag: numTag },
                      ]
                    : [{ tag: numTag }]
                }
                detail={<List.Item.Detail markdown={detailMarkdown} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Read">
                      <Action.Push
                        title="Read Full Post"
                        icon={Icon.Eye}
                        target={
                          <PostDetailView post={post} topicId={topicId} topicTitle={title} onUpdated={revalidate} />
                        }
                      />
                      <Action.OpenInBrowser title="Open Post in Browser" url={post.url} />
                      {topic?.pinned_header && (
                        <Action.Push
                          title="View Pinned Header"
                          icon={Icon.Pin}
                          shortcut={modShortcut(["shift"], "h")}
                          target={
                            <PostDetailView
                              post={topic.pinned_header}
                              topicId={topicId}
                              topicTitle={title}
                              onUpdated={revalidate}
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
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Navigation">
                      {activePage < totalPages && (
                        <Action
                          title="Next Page"
                          icon={Icon.ArrowRight}
                          shortcut={modShortcut(["shift"], "arrowRight")}
                          onAction={() => goToPage(activePage + 1)}
                        />
                      )}
                      {activePage > 1 && (
                        <Action
                          title="Previous Page"
                          icon={Icon.ArrowLeft}
                          shortcut={modShortcut(["shift"], "arrowLeft")}
                          onAction={() => goToPage(activePage - 1)}
                        />
                      )}
                      {totalPages > 1 && (
                        <Action.Push
                          title="Jump to Page"
                          icon={Icon.ArrowRightCircle}
                          shortcut={modShortcut(["shift"], "g")}
                          target={<JumpToPageForm currentPage={activePage} totalPages={totalPages} onJump={goToPage} />}
                        />
                      )}
                      {activePage > 1 && <Action title="First Page" icon={Icon.Rewind} onAction={() => goToPage(1)} />}
                      {activePage < totalPages && (
                        <Action title="Last Page" icon={Icon.Forward} onAction={() => goToPage(totalPages)} />
                      )}
                      <Action
                        title={`Spoilers: ${formatSpoilerLabel(spoilersMode)} (Cycle)`}
                        icon={Icon.EyeDisabled}
                        shortcut={modShortcut(["shift"], "s")}
                        onAction={() => setSpoilersMode((cur) => nextSpoilerMode(cur))}
                      />
                      <Action
                        title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setShowDetail((v) => !v)}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Participate">
                      <Action.Push
                        title="Reply to Topic"
                        icon={Icon.Reply}
                        shortcut={modShortcut(["shift"], "n")}
                        target={<ReplyPostForm topicId={topicId} topicTitle={title} onReplied={revalidate} />}
                      />
                      <Action.Push
                        title="Quote & Reply"
                        icon={Icon.QuotationMarks}
                        shortcut={modShortcut(["shift"], "q")}
                        target={
                          <ReplyPostForm topicId={topicId} topicTitle={title} quotePost={post} onReplied={revalidate} />
                        }
                      />
                      <Action
                        title="Add Topic to Favorites"
                        icon={Icon.Bookmark}
                        shortcut={modShortcut(["shift"], "f")}
                        onAction={handleAddFavorite}
                      />
                      <Action
                        title="Upvote Post (+1)"
                        icon={Icon.ThumbsUp}
                        shortcut={modShortcut(["alt", "shift"], "u")}
                        onAction={() => handleVoteKarma(post, "up")}
                      />
                      {post.author_id && (
                        <Action.Push
                          title="Change Author Reputation"
                          icon={Icon.Star}
                          target={
                            <ReputationForm
                              userId={post.author_id}
                              username={post.author}
                              postId={post.post_id}
                              onSubmitted={revalidate}
                            />
                          }
                        />
                      )}
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Copy">
                      <Action.CopyToClipboard
                        title="Copy Post URL"
                        content={post.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.CopyToClipboard title="Copy Topic URL" content={topicUrl} />
                      <Action.CopyToClipboard
                        title="Copy Post Text"
                        content={post.text}
                        shortcut={modShortcut(["shift"], "b")}
                      />
                    </ActionPanel.Section>

                    <ExtensionActionSection onRefresh={revalidate} webUrl={topicUrl} />

                    <ActionPanel.Section title="Negative Vote">
                      <Action
                        title="Downvote Post (-1)"
                        icon={Icon.ThumbsDown}
                        style={Action.Style.Destructive}
                        shortcut={modShortcut(["alt", "shift"], "d")}
                        onAction={() => handleVoteKarma(post, "down")}
                      />
                    </ActionPanel.Section>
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
