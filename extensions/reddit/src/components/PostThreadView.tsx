import { useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { getRedditClient, isAbortError } from "../lib/client";
import { formatRelativeTime, formatScore, getErrorMessage, modShortcut, truncateLine } from "../lib/format";
import { flattenCommentTree, mergeExpandedComments } from "../lib/parsers";
import type { CommentSort, MoreCommentsStub, RedditComment, RedditPost } from "../lib/types";
import {
  CommentFullDetailView,
  PostFullDetailView,
  SessionUtilitySection,
  buildCommentMarkdown,
  buildPostPreviewMarkdown,
} from "./CommonActions";
import { ReplyCommentForm } from "./ReplyCommentForm";
import { SubredditInfoView } from "./SubredditInfoView";
import { UserProfileView } from "./UserProfileView";

export interface PostThreadViewProps {
  postRef: string;
  initialPost?: RedditPost;
}

const COMMENT_SORT_OPTIONS: Array<{ title: string; value: CommentSort }> = [
  { title: "Best", value: "confidence" },
  { title: "Top", value: "top" },
  { title: "New", value: "new" },
  { title: "Controversial", value: "controversial" },
  { title: "Q&A", value: "qa" },
  { title: "Old", value: "old" },
];

function formatDepthPrefix(depth: number): string {
  if (depth <= 0) return "";
  return `${"\u2502 ".repeat(Math.min(depth, 5))}`;
}

/** Pushed List view for reading a full Reddit post and its nested comment thread. */
export function PostThreadView({ postRef, initialPost }: PostThreadViewProps) {
  const [sort, setSort] = useState<CommentSort>("confidence");
  const [showDetail, setShowDetail] = useState(true);
  const [extraComments, setExtraComments] = useState<RedditComment[]>([]);
  const [extraMoreStubs, setExtraMoreStubs] = useState<MoreCommentsStub[]>([]);
  const [expandedStubIds, setExpandedStubIds] = useState<Set<string>>(() => new Set());
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [voteOverrides, setVoteOverrides] = useState<Record<string, "up" | "down" | "none">>({});
  const [savedOverrides, setSavedOverrides] = useState<Record<string, boolean>>({});
  const [cachedPost, setCachedPost] = useState<{ ref: string; post: RedditPost } | null>(null);
  const currentKey = `${postRef}:${sort}`;
  const currentKeyRef = useRef(currentKey);
  currentKeyRef.current = currentKey;
  const activeThreadKeyRef = useRef(currentKey);
  const [threadErrorState, setThreadErrorState] = useState<{ key: string; error: Error } | null>(null);
  const abortable = useRef<AbortController | undefined>(undefined);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      loadMoreAbortRef.current?.abort();
      loadMoreAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setExtraComments([]);
    setExtraMoreStubs([]);
    setExpandedStubIds(new Set());
    setIsLoadingMore(false);
  }, [currentKey]);

  const {
    data,
    isLoading,
    error: baseError,
    revalidate,
  } = usePromise(
    async (refArg: string, sortArg: CommentSort) => {
      const fetchKey = `${refArg}:${sortArg}`;
      activeThreadKeyRef.current = fetchKey;
      const client = getRedditClient();
      const thread = await client.getPostThread({
        postRef: refArg,
        sort: sortArg,
        limit: 100,
        depth: 6,
        signal: abortable.current?.signal,
      });
      return {
        key: fetchKey,
        ref: refArg,
        thread,
        authenticated: client.hasAuthenticatedCredentials(),
      };
    },
    [postRef, sort],
    {
      abortable,
      failureToastOptions: { title: "Failed to load Reddit thread" },
      onData: () => {
        setThreadErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (baseError) {
      setThreadErrorState({ key: activeThreadKeyRef.current, error: baseError });
    }
  }, [baseError]);

  useEffect(() => {
    if (data?.thread.post) {
      setCachedPost({ ref: data.ref, post: data.thread.post });
    }
  }, [data]);

  const error = threadErrorState?.key === currentKey ? threadErrorState.error : undefined;
  const liveThread = data?.key === currentKey ? data.thread : undefined;
  const fallbackPost = cachedPost?.ref === postRef ? cachedPost.post : initialPost;
  const post = liveThread?.post ?? fallbackPost;
  const authenticated = Boolean(data?.authenticated);

  const flatComments = useMemo(() => {
    if (!liveThread) return [];
    const mergedTree = mergeExpandedComments(liveThread.comments, extraComments);
    return flattenCommentTree(mergedTree);
  }, [liveThread, extraComments]);

  const remainingMoreIds = useMemo(() => {
    if (!liveThread) return [];
    const loadedCommentIds = new Set(flatComments.map((c) => c.id.toLowerCase()));
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const stub of [...liveThread.moreStubs, ...extraMoreStubs]) {
      if (stub.isContinueThread) {
        const parentId = stub.parentId.replace(/^t1_/i, "").toLowerCase();
        if (parentId && !expandedStubIds.has(parentId) && !seen.has(parentId)) {
          seen.add(parentId);
          ids.push(parentId);
        }
      } else {
        for (const rawCid of stub.childrenIds) {
          const cid = rawCid.replace(/^t1_/i, "").toLowerCase();
          if (cid && !expandedStubIds.has(cid) && !loadedCommentIds.has(cid) && !seen.has(cid)) {
            seen.add(cid);
            ids.push(cid);
          }
        }
      }
    }
    return ids;
  }, [liveThread, extraMoreStubs, expandedStubIds, flatComments]);

  function getEffectiveVote(fullname: string, original?: "up" | "down"): "up" | "down" | undefined {
    const override = voteOverrides[fullname];
    if (override === "none") return undefined;
    if (override) return override;
    return original;
  }

  function getEffectiveSaved(fullname: string, original?: boolean): boolean {
    return fullname in savedOverrides ? savedOverrides[fullname] : Boolean(original);
  }

  async function handleVote(fullname: string, desired: "up" | "down", original?: "up" | "down") {
    const current = getEffectiveVote(fullname, original);
    const nextDir: 1 | -1 | 0 = current === desired ? 0 : desired === "up" ? 1 : -1;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating vote..." });
    try {
      await getRedditClient().vote(fullname, nextDir);
      setVoteOverrides((prev) => ({
        ...prev,
        [fullname]: nextDir === 1 ? "up" : nextDir === -1 ? "down" : "none",
      }));
      toast.style = Toast.Style.Success;
      toast.title = nextDir === 1 ? "Upvoted" : nextDir === -1 ? "Downvoted" : "Vote cleared";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to vote" });
    }
  }

  async function handleToggleSave(fullname: string, original?: boolean) {
    const current = getEffectiveSaved(fullname, original);
    const nextSaved = !current;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: nextSaved ? "Saving..." : "Unsaving...",
    });
    try {
      await getRedditClient().setSaved(fullname, nextSaved);
      setSavedOverrides((prev) => ({ ...prev, [fullname]: nextSaved }));
      toast.style = Toast.Style.Success;
      toast.title = nextSaved ? "Saved" : "Removed from Saved";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to update saved state" });
    }
  }

  async function handleLoadMoreComments() {
    if (!post || remainingMoreIds.length === 0 || isLoadingMore) return;
    const requestKey = currentKey;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;

    setIsLoadingMore(true);
    const batch = remainingMoreIds.slice(0, 4);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Loading more comments..." });
    try {
      const res = await getRedditClient().expandMoreComments({
        postId: post.id,
        commentIds: batch,
        sort,
        signal: controller.signal,
      });
      if (controller.signal.aborted || currentKeyRef.current !== requestKey) {
        return;
      }

      if (res.succeededIds.length > 0) {
        setExpandedStubIds((prev) => {
          const next = new Set(prev);
          for (const id of res.succeededIds) next.add(id.toLowerCase());
          return next;
        });
      }
      if (res.comments.length > 0) {
        setExtraComments((prev) => [...prev, ...res.comments]);
      }
      if (res.moreStubs.length > 0) {
        setExtraMoreStubs((prev) => [...prev, ...res.moreStubs]);
      }

      if (res.failedIds.length > 0) {
        toast.style = Toast.Style.Failure;
        toast.title =
          res.count > 0
            ? `Loaded ${res.count} comments; ${res.failedIds.length} branch${res.failedIds.length === 1 ? "" : "es"} failed`
            : "Some comment branches failed to load";
        toast.message = "Select Load More Comments again to retry failed branches.";
      } else {
        toast.style = Toast.Style.Success;
        toast.title = res.count > 0 ? `Loaded ${res.count} more comments` : "No additional comments returned";
      }
    } catch (err) {
      if (controller.signal.aborted || currentKeyRef.current !== requestKey || isAbortError(err)) {
        toast.hide();
        return;
      }
      await showFailureToast(err, { title: "Failed to load more comments" });
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
        setIsLoadingMore(false);
      }
    }
  }

  function handleSortChange(nextSort: string) {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setSort(nextSort as CommentSort);
    setExtraComments([]);
    setExtraMoreStubs([]);
    setExpandedStubIds(new Set());
    setIsLoadingMore(false);
  }

  function handleRefresh() {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setExtraComments([]);
    setExtraMoreStubs([]);
    setExpandedStubIds(new Set());
    setIsLoadingMore(false);
    void revalidate();
  }

  const navTitle = post ? `r/${post.subreddit}` : "Reddit Thread";
  const hasContent = Boolean(post);

  return (
    <List
      navigationTitle={navTitle}
      isLoading={isLoading || isLoadingMore}
      isShowingDetail={showDetail && hasContent}
      searchBarPlaceholder="Filter comments by text or author..."
      searchBarAccessory={
        <List.Dropdown tooltip="Sort Comments" value={sort} onChange={handleSortChange}>
          {COMMENT_SORT_OPTIONS.map((opt) => (
            <List.Dropdown.Item key={opt.value} title={`Sort: ${opt.title}`} value={opt.value} />
          ))}
        </List.Dropdown>
      }
    >
      {error && !hasContent ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Thread"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <SessionUtilitySection />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {post ? (
            <List.Section title="Post" subtitle={`r/${post.subreddit} · ${formatScore(post.score)} pts`}>
              {(() => {
                const postVote = getEffectiveVote(post.fullname, post.voted);
                const postSaved = getEffectiveSaved(post.fullname, post.saved);
                const accessories: List.Item.Accessory[] = [];
                if (postVote === "up") accessories.push({ icon: { source: Icon.ArrowUp, tintColor: Color.Orange } });
                else if (postVote === "down")
                  accessories.push({ icon: { source: Icon.ArrowDown, tintColor: Color.Blue } });
                if (postSaved) accessories.push({ icon: { source: Icon.Bookmark, tintColor: Color.Yellow } });
                accessories.push({ text: `${formatScore(post.score)} pts` });

                return (
                  <List.Item
                    key={`op-${post.fullname}`}
                    icon={Icon.Document}
                    title={post.title}
                    subtitle={`u/${post.author}`}
                    keywords={[post.author, post.subreddit, post.flair ?? ""]}
                    accessories={accessories}
                    detail={
                      <List.Item.Detail
                        markdown={buildPostPreviewMarkdown(post)}
                        metadata={
                          <List.Item.Detail.Metadata>
                            <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${post.subreddit}`} />
                            <List.Item.Detail.Metadata.Label title="Author" text={`u/${post.author}`} />
                            <List.Item.Detail.Metadata.Label
                              title="Score"
                              text={`${post.score.toLocaleString("en-US")}${post.upvoteRatio !== undefined ? ` (${Math.round(post.upvoteRatio * 100)}% upvoted)` : ""}`}
                            />
                            <List.Item.Detail.Metadata.Label
                              title="Comments"
                              text={post.numComments.toLocaleString("en-US")}
                            />
                            {post.createdAt ? (
                              <List.Item.Detail.Metadata.Label
                                title="Posted"
                                text={formatRelativeTime(post.createdAt)}
                              />
                            ) : null}
                            {post.flair ? <List.Item.Detail.Metadata.Label title="Flair" text={post.flair} /> : null}
                            {post.domain ? <List.Item.Detail.Metadata.Label title="Domain" text={post.domain} /> : null}
                          </List.Item.Detail.Metadata>
                        }
                      />
                    }
                    actions={
                      <ActionPanel>
                        <Action.Push
                          title="Read Full Post"
                          icon={Icon.Book}
                          target={<PostFullDetailView post={post} />}
                        />
                        <Action.OpenInBrowser title="Open Post in Browser" url={post.permalink} />
                        <ActionPanel.Section title="Navigate & Copy">
                          {post.url ? <Action.OpenInBrowser title="Open Link URL" url={post.url} /> : null}
                          <Action.Push
                            title="Inspect Subreddit Info"
                            icon={Icon.Info}
                            target={<SubredditInfoView subreddit={post.subreddit} />}
                          />
                          {post.author !== "[deleted]" ? (
                            <Action.Push
                              title="View Author Profile"
                              icon={Icon.Person}
                              target={<UserProfileView username={post.author} />}
                            />
                          ) : null}
                          <Action
                            title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                            icon={Icon.Sidebar}
                            shortcut={modShortcut(["shift"], "p")}
                            onAction={() => setShowDetail((prev) => !prev)}
                          />
                          <Action.CopyToClipboard
                            title="Copy Post Link"
                            content={post.permalink}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                          <Action.CopyToClipboard title="Copy Post Title" content={post.title} />
                        </ActionPanel.Section>
                        {authenticated ? (
                          <ActionPanel.Section title="Interact">
                            <Action
                              title={postVote === "up" ? "Remove Upvote" : "Upvote Post"}
                              icon={Icon.ArrowUp}
                              shortcut={modShortcut(["shift"], "u")}
                              onAction={() => handleVote(post.fullname, "up", post.voted)}
                            />
                            <Action
                              title={postVote === "down" ? "Remove Downvote" : "Downvote Post"}
                              icon={Icon.ArrowDown}
                              shortcut={modShortcut(["shift"], "d")}
                              onAction={() => handleVote(post.fullname, "down", post.voted)}
                            />
                            <Action
                              title={postSaved ? "Unsave Post" : "Save Post"}
                              icon={Icon.Bookmark}
                              shortcut={modShortcut(["shift"], "s")}
                              onAction={() => handleToggleSave(post.fullname, post.saved)}
                            />
                            <Action.Push
                              title="Reply to Post"
                              icon={Icon.SpeechBubble}
                              shortcut={modShortcut(["shift"], "r")}
                              target={
                                <ReplyCommentForm
                                  targetFullname={post.fullname}
                                  targetLabel={post.title}
                                  targetPreview={post.selftext}
                                  onReplied={handleRefresh}
                                />
                              }
                            />
                          </ActionPanel.Section>
                        ) : null}
                        <SessionUtilitySection onRefresh={handleRefresh} />
                      </ActionPanel>
                    }
                  />
                );
              })()}
            </List.Section>
          ) : null}

          {post ? (
            <List.Section
              title="Comments"
              subtitle={
                error && !liveThread
                  ? "Failed to load comments"
                  : `${flatComments.length} loaded${post.numComments > flatComments.length ? ` of ${post.numComments}` : ""}`
              }
            >
              {error && !liveThread ? (
                <List.Item
                  key="comments-load-error"
                  icon={{ source: Icon.Warning, tintColor: Color.Red }}
                  title="Could Not Load Comments"
                  subtitle={getErrorMessage(error)}
                  detail={
                    <List.Item.Detail
                      markdown={`## Could Not Load Comments\n\n${getErrorMessage(error)}\n\nPress **Enter** to retry, or open the thread in your browser.`}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action title="Retry Loading Comments" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                      <Action.OpenInBrowser title="Open Thread in Browser" url={post.permalink} />
                      <SessionUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              ) : null}
              {flatComments.map((comment) => {
                const cVote = getEffectiveVote(comment.fullname, comment.voted);
                const cSaved = getEffectiveSaved(comment.fullname, comment.saved);
                const prefix = formatDepthPrefix(comment.depth);
                const authorLabel = `${comment.author}${comment.isSubmitter ? " [OP]" : comment.distinguished === "moderator" ? " [MOD]" : ""}`;
                const commentUrl = comment.permalink || post.permalink;

                const accessories: List.Item.Accessory[] = [];
                if (cVote === "up") accessories.push({ icon: { source: Icon.ArrowUp, tintColor: Color.Orange } });
                else if (cVote === "down")
                  accessories.push({ icon: { source: Icon.ArrowDown, tintColor: Color.Blue } });
                if (cSaved) accessories.push({ icon: { source: Icon.Bookmark, tintColor: Color.Yellow } });
                accessories.push({ text: formatScore(comment.score) });

                return (
                  <List.Item
                    key={comment.fullname}
                    title={`${prefix}${truncateLine(comment.body || "[deleted]", 76)}`}
                    subtitle={authorLabel}
                    keywords={[comment.author, comment.body]}
                    accessories={accessories}
                    detail={
                      <List.Item.Detail
                        markdown={buildCommentMarkdown(comment)}
                        metadata={
                          <List.Item.Detail.Metadata>
                            <List.Item.Detail.Metadata.Label title="Author" text={`u/${comment.author}`} />
                            <List.Item.Detail.Metadata.Label title="Score" text={`${formatScore(comment.score)} pts`} />
                            <List.Item.Detail.Metadata.Label title="Depth" text={`Level ${comment.depth + 1}`} />
                            {comment.createdAt ? (
                              <List.Item.Detail.Metadata.Label
                                title="Posted"
                                text={formatRelativeTime(comment.createdAt)}
                              />
                            ) : null}
                            {comment.authorFlair ? (
                              <List.Item.Detail.Metadata.Label title="Flair" text={comment.authorFlair} />
                            ) : null}
                          </List.Item.Detail.Metadata>
                        }
                      />
                    }
                    actions={
                      <ActionPanel>
                        <Action.Push
                          title="Read Full Comment"
                          icon={Icon.SpeechBubble}
                          target={<CommentFullDetailView comment={comment} postPermalink={post.permalink} />}
                        />
                        <Action.OpenInBrowser title="Open Comment in Browser" url={commentUrl} />
                        <ActionPanel.Section title="Navigate & Copy">
                          {comment.author !== "[deleted]" ? (
                            <Action.Push
                              title="View Author Profile"
                              icon={Icon.Person}
                              target={<UserProfileView username={comment.author} />}
                            />
                          ) : null}
                          <Action
                            title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                            icon={Icon.Sidebar}
                            shortcut={modShortcut(["shift"], "p")}
                            onAction={() => setShowDetail((prev) => !prev)}
                          />
                          <Action.CopyToClipboard
                            title="Copy Comment Text"
                            content={comment.body}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                          <Action.CopyToClipboard title="Copy Comment Link" content={commentUrl} />
                        </ActionPanel.Section>
                        {authenticated ? (
                          <ActionPanel.Section title="Interact">
                            <Action
                              title={cVote === "up" ? "Remove Upvote" : "Upvote Comment"}
                              icon={Icon.ArrowUp}
                              shortcut={modShortcut(["shift"], "u")}
                              onAction={() => handleVote(comment.fullname, "up", comment.voted)}
                            />
                            <Action
                              title={cVote === "down" ? "Remove Downvote" : "Downvote Comment"}
                              icon={Icon.ArrowDown}
                              shortcut={modShortcut(["shift"], "d")}
                              onAction={() => handleVote(comment.fullname, "down", comment.voted)}
                            />
                            <Action
                              title={cSaved ? "Unsave Comment" : "Save Comment"}
                              icon={Icon.Bookmark}
                              shortcut={modShortcut(["shift"], "s")}
                              onAction={() => handleToggleSave(comment.fullname, comment.saved)}
                            />
                            <Action.Push
                              title="Reply to Comment"
                              icon={Icon.SpeechBubble}
                              shortcut={modShortcut(["shift"], "r")}
                              target={
                                <ReplyCommentForm
                                  targetFullname={comment.fullname}
                                  targetLabel={`u/${comment.author}`}
                                  targetPreview={comment.body}
                                  onReplied={handleRefresh}
                                />
                              }
                            />
                          </ActionPanel.Section>
                        ) : null}
                        {remainingMoreIds.length > 0 ? (
                          <ActionPanel.Section title="Thread">
                            <Action
                              title="Load More Comments"
                              icon={Icon.Plus}
                              shortcut={modShortcut(["shift"], "m")}
                              onAction={handleLoadMoreComments}
                            />
                          </ActionPanel.Section>
                        ) : null}
                        <SessionUtilitySection onRefresh={handleRefresh} />
                      </ActionPanel>
                    }
                  />
                );
              })}

              {remainingMoreIds.length > 0 ? (
                <List.Item
                  key="load-more-comments"
                  icon={Icon.PlusCircle}
                  title="Load More Comments"
                  subtitle={`${remainingMoreIds.length} collapsed branch${remainingMoreIds.length === 1 ? "" : "es"} available`}
                  actions={
                    <ActionPanel>
                      <Action title="Load More Comments" icon={Icon.Plus} onAction={handleLoadMoreComments} />
                      <Action.OpenInBrowser title="Open Thread in Browser" url={post.permalink} />
                      <SessionUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              ) : null}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
