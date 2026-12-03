import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  getErrorMessage,
  modShortcut,
  truncateLine,
} from "../oauth/format";
import { useScopedError } from "../oauth/hooks";
import { flattenCommentTree, mergeExpandedComments } from "../oauth/parsers";
import { isAbortError } from "../oauth/redditAuth";
import { getRedditOAuthClient } from "../oauth/redditOAuthClient";
import type { CommentSort, MoreCommentsStub, RedditComment, RedditPost } from "../oauth/types";
import { isSafeHttpUrl } from "../oauth/urls";
import {
  AccountUtilitySection,
  CommentFullDetailView,
  PostFullDetailView,
  buildCommentMarkdown,
  buildPostPreviewMarkdown,
  openRedditAccountCommand,
} from "./CommonActions";
import { ReplyCommentForm } from "./ReplyCommentForm";
import { SubredditInfoView } from "./SubredditInfoView";
import { UserProfileView } from "./UserProfileView";

export interface PostThreadViewProps {
  postRef: string;
  initialPost?: RedditPost;
  onBrowseSubreddit?: (subreddit: string) => void;
}

const SORT_LABELS: Record<CommentSort, string> = {
  confidence: "Best",
  top: "Top",
  new: "New",
  controversial: "Controversial",
  qa: "Q&A",
  old: "Old",
};

function formatCommentTitle(comment: RedditComment): string {
  const indent = comment.depth > 0 ? `${"\u2502 ".repeat(Math.min(comment.depth, 5))}` : "";
  const badges: string[] = [];
  if (comment.isSubmitter) badges.push("OP");
  if (comment.distinguished === "moderator") badges.push("MOD");
  if (comment.distinguished === "admin") badges.push("ADMIN");
  if (comment.stickied) badges.push("PIN");
  const badgePrefix = badges.length > 0 ? `[${badges.join("/")}] ` : "";
  const excerpt = truncateLine(comment.body || "[empty comment]", Math.max(24, 72 - comment.depth * 6));
  return `${indent}${badgePrefix}u/${comment.author}: ${excerpt}`;
}

export function PostThreadView({ postRef, initialPost, onBrowseSubreddit }: PostThreadViewProps) {
  const [sort, setSort] = useState<CommentSort>("confidence");
  const [isShowingDetail, setIsShowingDetail] = useState(true);
  const [extraComments, setExtraComments] = useState<RedditComment[]>([]);
  const [extraMoreStubs, setExtraMoreStubs] = useState<MoreCommentsStub[]>([]);
  const [loadedChildrenIds, setLoadedChildrenIds] = useState<string[]>([]);
  const [loadedContinueParentIds, setLoadedContinueParentIds] = useState<string[]>([]);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [voteOverrides, setVoteOverrides] = useState<Record<string, "up" | "down" | undefined>>({});
  const [saveOverrides, setSaveOverrides] = useState<Record<string, boolean>>({});

  const threadKey = `${postRef}::${sort}`;
  const currentKeyRef = useRef(threadKey);
  const activeFetchKeyRef = useRef(threadKey);
  const threadAbortRef = useRef<AbortController | undefined>(undefined);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const forceRefreshRef = useRef(false);

  currentKeyRef.current = threadKey;

  useEffect(() => {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setExtraComments([]);
    setExtraMoreStubs([]);
    setLoadedChildrenIds([]);
    setLoadedContinueParentIds([]);
    setIsLoadingMore(false);
  }, [threadKey]);

  useEffect(() => {
    return () => {
      loadMoreAbortRef.current?.abort();
      loadMoreAbortRef.current = null;
    };
  }, []);

  const { data, isLoading, error, revalidate } = usePromise(
    async (ref: string, selectedSort: CommentSort) => {
      const fetchKey = `${ref}::${selectedSort}`;
      activeFetchKeyRef.current = fetchKey;
      const forceRefresh = forceRefreshRef.current;
      forceRefreshRef.current = false;
      const thread = await getRedditOAuthClient().getPostThread({
        postRef: ref,
        sort: selectedSort,
        forceRefresh,
        signal: threadAbortRef.current?.signal,
      });
      return { key: fetchKey, thread };
    },
    [postRef, sort],
    {
      abortable: threadAbortRef,
      failureToastOptions: {
        title: "Failed to Load Thread",
      },
    },
  );

  const scopedError = useScopedError(threadKey, error, isLoading, activeFetchKeyRef);
  const liveThread = data?.key === threadKey ? data.thread : undefined;

  const post: RedditPost | undefined = useMemo(() => {
    const base = liveThread?.post ?? initialPost;
    if (!base) return undefined;
    const hasVoteOverride = Object.prototype.hasOwnProperty.call(voteOverrides, base.fullname);
    const hasSaveOverride = Object.prototype.hasOwnProperty.call(saveOverrides, base.fullname);
    return {
      ...base,
      ...(hasVoteOverride ? { voted: voteOverrides[base.fullname] } : {}),
      ...(hasSaveOverride ? { saved: saveOverrides[base.fullname] } : {}),
    };
  }, [liveThread?.post, initialPost, voteOverrides, saveOverrides]);

  const isOAuth = liveThread?.source === "oauth";

  const mergedTree = useMemo(
    () => mergeExpandedComments(liveThread?.comments ?? [], extraComments),
    [liveThread?.comments, extraComments],
  );

  const flatComments = useMemo(() => {
    return flattenCommentTree(mergedTree).map((comment) => {
      const hasVoteOverride = Object.prototype.hasOwnProperty.call(voteOverrides, comment.fullname);
      const hasSaveOverride = Object.prototype.hasOwnProperty.call(saveOverrides, comment.fullname);
      if (!hasVoteOverride && !hasSaveOverride) return comment;
      return {
        ...comment,
        ...(hasVoteOverride ? { voted: voteOverrides[comment.fullname] } : {}),
        ...(hasSaveOverride ? { saved: saveOverrides[comment.fullname] } : {}),
      };
    });
  }, [mergedTree, voteOverrides, saveOverrides]);

  const { remainingChildrenIds, remainingContinueParentIds } = useMemo(() => {
    const loadedChildSet = new Set(loadedChildrenIds);
    const loadedContinueSet = new Set(loadedContinueParentIds);
    const childIds: string[] = [];
    const seenChild = new Set<string>();
    const continueIds: string[] = [];
    const seenContinue = new Set<string>();

    const allStubs = [...(liveThread?.moreStubs ?? []), ...extraMoreStubs];
    for (const stub of allStubs) {
      if (stub.isContinueThread) {
        const cleanParent = stub.parentId.replace(/^t1_/i, "").toLowerCase();
        if (cleanParent && !loadedContinueSet.has(cleanParent) && !seenContinue.has(cleanParent)) {
          seenContinue.add(cleanParent);
          continueIds.push(cleanParent);
        }
      } else {
        for (const rawId of stub.childrenIds) {
          const cleanId = rawId.replace(/^t1_/i, "").toLowerCase();
          if (cleanId && !loadedChildSet.has(cleanId) && !seenChild.has(cleanId)) {
            seenChild.add(cleanId);
            childIds.push(cleanId);
          }
        }
      }
    }

    return { remainingChildrenIds: childIds, remainingContinueParentIds: continueIds };
  }, [liveThread?.moreStubs, extraMoreStubs, loadedChildrenIds, loadedContinueParentIds]);

  const remainingMoreCount = remainingChildrenIds.length + remainingContinueParentIds.length;

  const handleRefresh = () => {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setExtraComments([]);
    setExtraMoreStubs([]);
    setLoadedChildrenIds([]);
    setLoadedContinueParentIds([]);
    setIsLoadingMore(false);
    forceRefreshRef.current = true;
    void revalidate();
  };

  const handleVote = async (fullname: string, currentVote: "up" | "down" | undefined, targetVote: "up" | "down") => {
    const nextVote = currentVote === targetVote ? undefined : targetVote;
    const dir: 1 | -1 | 0 = nextVote === "up" ? 1 : nextVote === "down" ? -1 : 0;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: dir === 1 ? "Upvoting..." : dir === -1 ? "Downvoting..." : "Clearing Vote...",
      });
      await getRedditOAuthClient().vote(fullname, dir);
      setVoteOverrides((prev) => ({ ...prev, [fullname]: nextVote }));
      toast.style = Toast.Style.Success;
      toast.title = dir === 1 ? "Upvoted" : dir === -1 ? "Downvoted" : "Vote Removed";
    } catch (err) {
      await showFailureToast(err, { title: "Vote Failed" });
    }
  };

  const handleToggleSave = async (fullname: string, currentlySaved: boolean) => {
    const nextSaved = !currentlySaved;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: nextSaved ? "Saving..." : "Unsaving...",
      });
      await getRedditOAuthClient().setSaved(fullname, nextSaved);
      setSaveOverrides((prev) => ({ ...prev, [fullname]: nextSaved }));
      toast.style = Toast.Style.Success;
      toast.title = nextSaved ? "Saved" : "Unsaved";
    } catch (err) {
      await showFailureToast(err, { title: nextSaved ? "Save Failed" : "Unsave Failed" });
    }
  };

  const handleLoadMoreComments = async () => {
    if (!post || !isOAuth || isLoading || isLoadingMore || remainingMoreCount === 0) return;

    const requestKey = currentKeyRef.current;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setIsLoadingMore(true);

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Loading More Comments..." });
      const res = await getRedditOAuthClient().expandMoreComments({
        postId: post.id,
        childrenIds: remainingChildrenIds,
        continueThreadParentIds: remainingContinueParentIds,
        sort,
        signal: controller.signal,
      });

      if (controller.signal.aborted || currentKeyRef.current !== requestKey) {
        return;
      }

      if (res.comments.length > 0) {
        setExtraComments((prev) => [...prev, ...res.comments]);
      }
      if (res.moreStubs.length > 0) {
        setExtraMoreStubs((prev) => [...prev, ...res.moreStubs]);
      }
      if (res.succeededChildrenIds.length > 0) {
        setLoadedChildrenIds((prev) => [...prev, ...res.succeededChildrenIds]);
      }
      if (res.succeededContinueIds.length > 0) {
        setLoadedContinueParentIds((prev) => [...prev, ...res.succeededContinueIds]);
      }

      toast.style = Toast.Style.Success;
      toast.title =
        res.failedIds.length > 0
          ? `Loaded ${res.count} More Comments (${res.failedIds.length} Failed)`
          : `Loaded ${res.count} More Comments`;
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || currentKeyRef.current !== requestKey) {
        return;
      }
      await showFailureToast(err, { title: "Failed to Load More Comments" });
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
        setIsLoadingMore(false);
      }
    }
  };

  const navTitle = post ? truncateLine(post.title, 60) : "Reddit Thread";
  const safePostExternalUrl = post?.url && isSafeHttpUrl(post.url) ? post.url : undefined;
  const canInspectPostAuthor = Boolean(post && post.author !== "[deleted]" && post.author !== "[unknown]");

  return (
    <List
      isLoading={isLoading || isLoadingMore}
      isShowingDetail={isShowingDetail}
      navigationTitle={navTitle}
      searchBarPlaceholder="Filter comments in this thread..."
      searchBarAccessory={
        <List.Dropdown tooltip="Comment Sort" value={sort} onChange={(val) => setSort(val as CommentSort)}>
          {(Object.keys(SORT_LABELS) as CommentSort[]).map((key) => (
            <List.Dropdown.Item key={key} title={SORT_LABELS[key]} value={key} />
          ))}
        </List.Dropdown>
      }
    >
      {post && (
        <List.Section title={`Original Post \u00b7 r/${post.subreddit}`}>
          <List.Item
            id={`post-${post.fullname}`}
            title={post.title}
            subtitle={!isShowingDetail ? `u/${post.author}` : undefined}
            icon={{ source: Icon.Document, tintColor: Color.Orange }}
            accessories={[
              ...(post.score !== undefined ? [{ text: formatScore(post.score), tooltip: "Score" }] : []),
              ...(post.numComments !== undefined
                ? [{ icon: Icon.Message, text: formatScore(post.numComments), tooltip: "Comments" }]
                : []),
              ...(post.voted === "up" ? [{ icon: { source: Icon.ArrowUp, tintColor: Color.Orange } }] : []),
              ...(post.voted === "down" ? [{ icon: { source: Icon.ArrowDown, tintColor: Color.Blue } }] : []),
              ...(post.saved ? [{ icon: { source: Icon.Bookmark, tintColor: Color.Yellow } }] : []),
            ]}
            detail={<List.Item.Detail markdown={buildPostPreviewMarkdown(post)} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.Push title="Read Full Post" icon={Icon.Text} target={<PostFullDetailView post={post} />} />
                  <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                  {safePostExternalUrl && (
                    <Action.OpenInBrowser
                      title="Open Link in Browser"
                      url={safePostExternalUrl}
                      icon={Icon.Link}
                      shortcut={modShortcut(["shift"], "o")}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Post Link"
                    content={post.permalink}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                    icon={Icon.Sidebar}
                    shortcut={modShortcut(["shift"], "d")}
                    onAction={() => setIsShowingDetail((prev) => !prev)}
                  />
                </ActionPanel.Section>

                {isOAuth && (
                  <ActionPanel.Section title="Interact">
                    {!post.locked && !post.archived && (
                      <Action.Push
                        title="Reply to Post"
                        icon={Icon.Message}
                        shortcut={modShortcut(["shift"], "r")}
                        target={
                          <ReplyCommentForm
                            targetFullname={post.fullname}
                            targetLabel={`r/${post.subreddit} \u2014 ${post.title}`}
                            targetPreview={post.selftext}
                            onSubmitted={() => {
                              void revalidate();
                            }}
                          />
                        }
                      />
                    )}
                    <Action
                      title={post.voted === "up" ? "Remove Upvote" : "Upvote Post"}
                      icon={Icon.ArrowUp}
                      shortcut={modShortcut(["shift"], "u")}
                      onAction={() => handleVote(post.fullname, post.voted, "up")}
                    />
                    <Action
                      title={post.voted === "down" ? "Remove Downvote" : "Downvote Post"}
                      icon={Icon.ArrowDown}
                      shortcut={modShortcut(["alt"], "d")}
                      onAction={() => handleVote(post.fullname, post.voted, "down")}
                    />
                    <Action
                      title={post.saved ? "Unsave Post" : "Save Post"}
                      icon={Icon.Bookmark}
                      shortcut={modShortcut(["shift"], "s")}
                      onAction={() => handleToggleSave(post.fullname, Boolean(post.saved))}
                    />
                  </ActionPanel.Section>
                )}

                <ActionPanel.Section title="Explore">
                  <Action.Push
                    title="Inspect Subreddit Info"
                    icon={Icon.Info}
                    shortcut={modShortcut(["shift"], "i")}
                    target={<SubredditInfoView subreddit={post.subreddit} onBrowseSubreddit={onBrowseSubreddit} />}
                  />
                  {canInspectPostAuthor && (
                    <Action.Push
                      title="View Author Profile"
                      icon={Icon.Person}
                      shortcut={modShortcut(["shift"], "p")}
                      target={<UserProfileView username={post.author} />}
                    />
                  )}
                  {onBrowseSubreddit && (
                    <Action
                      title="Browse Subreddit"
                      icon={Icon.List}
                      onAction={() => onBrowseSubreddit(post.subreddit)}
                    />
                  )}
                </ActionPanel.Section>

                {!isOAuth && liveThread?.source === "rss" && (
                  <ActionPanel.Section title="Account">
                    <Action
                      title="Sign in with Reddit"
                      icon={Icon.PersonCircle}
                      onAction={() => {
                        void openRedditAccountCommand();
                      }}
                    />
                  </ActionPanel.Section>
                )}

                <AccountUtilitySection onRefresh={handleRefresh} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {scopedError && post && (
        <List.Section title="Comments Error">
          <List.Item
            id="thread-load-error"
            title="Could Not Load Comments"
            subtitle={getErrorMessage(scopedError)}
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            detail={
              <List.Item.Detail
                markdown={`### Comments Load Failed\n\n${escapeMarkdownText(getErrorMessage(scopedError))}`}
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                  <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                </ActionPanel.Section>
                <AccountUtilitySection />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {flatComments.length > 0 && (
        <List.Section
          title={`Comments (${flatComments.length}${liveThread?.source === "rss" ? " \u00b7 Public Atom Feed" : ""})`}
        >
          {flatComments.map((comment, idx) => {
            const safeCommentUrl =
              comment.permalink && isSafeHttpUrl(comment.permalink) ? comment.permalink : undefined;
            const canInspectAuthor = comment.author !== "[deleted]" && comment.author !== "[unknown]";

            return (
              <List.Item
                key={`${comment.fullname}-${idx}`}
                title={formatCommentTitle(comment)}
                keywords={[comment.author, comment.body]}
                accessories={[
                  ...(comment.score !== undefined ? [{ text: formatScore(comment.score), tooltip: "Score" }] : []),
                  ...(comment.createdAt ? [{ text: formatRelativeTime(comment.createdAt) }] : []),
                  ...(comment.voted === "up" ? [{ icon: { source: Icon.ArrowUp, tintColor: Color.Orange } }] : []),
                  ...(comment.voted === "down" ? [{ icon: { source: Icon.ArrowDown, tintColor: Color.Blue } }] : []),
                  ...(comment.saved ? [{ icon: { source: Icon.Bookmark, tintColor: Color.Yellow } }] : []),
                ]}
                detail={<List.Item.Detail markdown={buildCommentMarkdown(comment, post?.title)} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.Push
                        title="Read Full Comment"
                        icon={Icon.Text}
                        target={<CommentFullDetailView comment={comment} postTitle={post?.title} />}
                      />
                      {safeCommentUrl && (
                        <Action.OpenInBrowser title="Open Comment on Reddit" url={safeCommentUrl} icon={Icon.Globe} />
                      )}
                      <Action.CopyToClipboard
                        title="Copy Comment Text"
                        content={comment.body}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      {safeCommentUrl && (
                        <Action.CopyToClipboard
                          title="Copy Comment Link"
                          content={safeCommentUrl}
                          shortcut={Keyboard.Shortcut.Common.CopyName}
                        />
                      )}
                      <Action
                        title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setIsShowingDetail((prev) => !prev)}
                      />
                    </ActionPanel.Section>

                    {isOAuth && (
                      <ActionPanel.Section title="Interact">
                        {!post?.locked && !post?.archived && (
                          <Action.Push
                            title="Reply to Comment"
                            icon={Icon.Message}
                            shortcut={modShortcut(["shift"], "r")}
                            target={
                              <ReplyCommentForm
                                targetFullname={comment.fullname}
                                targetLabel={`Comment by u/${comment.author}`}
                                targetPreview={comment.body}
                                onSubmitted={() => {
                                  void revalidate();
                                }}
                              />
                            }
                          />
                        )}
                        <Action
                          title={comment.voted === "up" ? "Remove Upvote" : "Upvote Comment"}
                          icon={Icon.ArrowUp}
                          shortcut={modShortcut(["shift"], "u")}
                          onAction={() => handleVote(comment.fullname, comment.voted, "up")}
                        />
                        <Action
                          title={comment.voted === "down" ? "Remove Downvote" : "Downvote Comment"}
                          icon={Icon.ArrowDown}
                          shortcut={modShortcut(["alt"], "d")}
                          onAction={() => handleVote(comment.fullname, comment.voted, "down")}
                        />
                        <Action
                          title={comment.saved ? "Unsave Comment" : "Save Comment"}
                          icon={Icon.Bookmark}
                          shortcut={modShortcut(["shift"], "s")}
                          onAction={() => handleToggleSave(comment.fullname, Boolean(comment.saved))}
                        />
                      </ActionPanel.Section>
                    )}

                    {canInspectAuthor && (
                      <ActionPanel.Section title="Explore">
                        <Action.Push
                          title="View Author Profile"
                          icon={Icon.Person}
                          shortcut={modShortcut(["shift"], "p")}
                          target={<UserProfileView username={comment.author} />}
                        />
                      </ActionPanel.Section>
                    )}

                    {isOAuth && remainingMoreCount > 0 && (
                      <ActionPanel.Section title="Thread">
                        <Action
                          title="Load More Comments"
                          icon={Icon.PlusCircle}
                          shortcut={modShortcut(["shift"], "m")}
                          onAction={handleLoadMoreComments}
                        />
                      </ActionPanel.Section>
                    )}

                    <AccountUtilitySection onRefresh={handleRefresh} />
                  </ActionPanel>
                }
              />
            );
          })}

          {isOAuth && remainingMoreCount > 0 && (
            <List.Item
              id="load-more-comments"
              title={`Load More Comments (${remainingMoreCount} Collapsed)`}
              icon={{ source: Icon.PlusCircle, tintColor: Color.Orange }}
              detail={
                <List.Item.Detail
                  markdown={`### Collapsed Comments Available\n\nPress **Enter** to load the next batch of collapsed comments via Reddit's official OAuth API (${remainingMoreCount} remaining).`}
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action title="Load More Comments" icon={Icon.PlusCircle} onAction={handleLoadMoreComments} />
                    {post && (
                      <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                    )}
                  </ActionPanel.Section>
                  <AccountUtilitySection onRefresh={handleRefresh} />
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}

      {!isLoading && !scopedError && post && flatComments.length === 0 && (
        <List.Section title="Comments">
          <List.Item
            id="no-comments"
            title="No Comments Loaded"
            subtitle={
              liveThread?.source === "rss"
                ? "Sign in via Reddit Account for full nested comments and voting"
                : "Be the first to reply"
            }
            icon={Icon.Message}
            detail={
              <List.Item.Detail
                markdown={
                  liveThread?.source === "rss"
                    ? "### No Comments in Public Feed\n\nSign in via **Reddit Account** for full nested comment threads, comment voting, and replying."
                    : "### No Comments Yet\n\nNo comments were returned for this thread."
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                  {!isOAuth && (
                    <Action
                      title="Sign in with Reddit"
                      icon={Icon.PersonCircle}
                      onAction={() => {
                        void openRedditAccountCommand();
                      }}
                    />
                  )}
                </ActionPanel.Section>
                <AccountUtilitySection onRefresh={handleRefresh} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {!isLoading && !post && (
        <List.EmptyView
          icon={scopedError ? { source: Icon.ExclamationMark, tintColor: Color.Red } : Icon.Message}
          title={scopedError ? "Could Not Load Thread" : "Thread Unavailable"}
          description={scopedError ? getErrorMessage(scopedError) : "No thread data was returned."}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <AccountUtilitySection />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
