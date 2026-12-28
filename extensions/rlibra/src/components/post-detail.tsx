import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getCachedAvatar, loadCircularAvatars } from "../lib/avatars";
import {
  type Emoji,
  type PostDetail as PostDetailData,
  type PostSummary,
  describeError,
  getPost,
} from "../lib/api";
import { SITE_URL } from "../lib/constants";
import { loadEmojis } from "../lib/emojis";
import {
  accessGuardLabel,
  authorRoleTag,
  formatRelativeTime,
  postPath,
  postTypeLabel,
  postUrl,
  PRO_ICON_URL,
  renderAvatar,
  renderAuthorMarkdown,
  renderReactionBar,
  renderRewardBar,
  renderTagRow,
  renderMarkdown,
} from "../lib/format";
import { recommendedEmojis } from "../lib/reactions";
import { findRewardByUser } from "../lib/rewards";
import { UI } from "../lib/strings";
import type { AuthState } from "../lib/use-auth";
import { AboutView } from "./about";
import { CommentForm } from "./comment-form";
import {
  type CommentsState,
  buildCommentDisplayTree,
  buildCommentsMarkdown,
  buildCommentsPlainText,
  collectCommentAvatarUrls,
  fetchAllReplies,
  flattenDisplayTree,
} from "./comment-content";
import { FullscreenLoadingView } from "./fullscreen-loading";
import { InteractionTargetsView } from "./interaction-targets";
import { RewardForm } from "./reward-form";

export interface PostLoadMoreResult {
  posts: PostSummary[];
  hasMore: boolean;
}

interface PostDetailViewProps {
  auth: AuthState;
  shortId: string;
  summary?: PostSummary;
  posts?: PostSummary[];
  postIndex?: number;
  hasMore?: boolean;
  onLoadMore?: (
    knownPostIds: ReadonlySet<string>,
  ) => Promise<PostLoadMoreResult | undefined>;
  showNavigationTitle?: boolean;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

function buildPostMarkdown(
  post: PostDetailData,
  emojis: Emoji[],
  avatarSources: Record<string, string>,
): string {
  const title = post.title?.trim() || UI.common.untitled;

  if (post.access_guard && post.access_guard.passed === false) {
    const heading =
      post.access_guard.type === "guardian" && !post.title?.trim()
        ? UI.post.guardianOnlyHeading
        : title;
    return `# ${heading}

> ${accessGuardLabel(post.access_guard)}

${UI.post.accessDenied}`;
  }

  const roleTag = authorRoleTag(post.author?.role);
  const showIdentity = !post.is_anonymous_author;
  const author = renderAuthorMarkdown(post.author, {
    includeLevel: showIdentity,
    tags: showIdentity && roleTag ? [roleTag] : [],
    showIcons: showIdentity,
  });
  const avatarUrl = post.author?.avatar_url;
  const avatarSource = avatarUrl
    ? (avatarSources[avatarUrl] ?? getCachedAvatar(avatarUrl))
    : undefined;
  const proSource =
    avatarSources[PRO_ICON_URL] ?? getCachedAvatar(PRO_ICON_URL);
  const avatar = renderAvatar(
    post.author,
    20,
    avatarSource,
    showIdentity,
    proSource,
  );
  const metadataParts = [
    formatRelativeTime(post.created_at),
    UI.post.commentsCount(post.comment_count ?? 0),
    UI.post.viewsCount(post.views ?? 0),
  ];
  if (post.node?.name) metadataParts.push(post.node.name);
  if (post.type && post.type !== "normal" && post.type !== "default") {
    metadataParts.push(postTypeLabel(post.type));
  }
  const header = `${avatar} ${author} ｜ ${metadataParts.join(" ｜ ")}`;
  const content = post.content?.trim();
  const body = content ? renderMarkdown(content, emojis) : UI.post.emptyContent;
  const reactionPills = renderReactionBar(post.reactions_summary);
  const rewardBar = renderRewardBar(post.rewards, avatarSources);
  const tagRow = renderTagRow((post.tags ?? []).map((tag) => tag.name));
  const bottomRow = [reactionPills, rewardBar, tagRow]
    .filter(Boolean)
    .join(" ");
  const bottom = bottomRow ? `\n\n${bottomRow}` : "";
  return `# ${title}\n\n${header}\n\n${body}${bottom}`;
}

function buildMergedMarkdown(
  post: PostDetailData,
  commentsMarkdown: string,
  emojis: Emoji[],
  avatarSources: Record<string, string>,
): string {
  const postMarkdown = buildPostMarkdown(post, emojis, avatarSources);
  const attribution = UI.post.attribution(postUrl(post));

  if (post.access_guard && post.access_guard.passed === false) {
    return `${postMarkdown}${attribution}`;
  }

  return `${postMarkdown}\n\n---\n\n${commentsMarkdown}${attribution}`;
}

export function PostDetailView({
  auth,
  shortId,
  summary,
  posts,
  postIndex,
  hasMore,
  onLoadMore,
  showNavigationTitle = false,
}: PostDetailViewProps) {
  const [post, setPost] = useState<PostDetailData>();
  const [comments, setComments] = useState<CommentsState>({
    items: [],
    pinned: [],
  });
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const [avatarSources, setAvatarSources] = useState<Record<string, string>>(
    {},
  );
  const [isPostLoading, setIsPostLoading] = useState(true);
  const [isCommentsLoading, setIsCommentsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [commentsError, setCommentsError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const latestPostRequest = useRef(0);
  const latestCommentsRequest = useRef(0);
  const commentsRef = useRef(comments);
  const commentsPromiseRef = useRef<Promise<CommentsState> | null>(null);
  const [navigationPosts, setNavigationPosts] = useState<PostSummary[]>(
    () => posts ?? [],
  );
  const navigationPostsRef = useRef<PostSummary[]>(posts ?? []);
  const [navigationHasMore, setNavigationHasMore] = useState(Boolean(hasMore));
  const navigationHasMoreRef = useRef(Boolean(hasMore));
  const isLoadingNextRef = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(() => {
    if (!posts?.length) return -1;
    if (
      typeof postIndex === "number" &&
      posts[postIndex]?.short_id === shortId
    ) {
      return postIndex;
    }
    return posts.findIndex((item) => item.short_id === shortId);
  });
  const currentIndexRef = useRef(currentIndex);

  navigationPostsRef.current = navigationPosts;
  navigationHasMoreRef.current = navigationHasMore;
  currentIndexRef.current = currentIndex;

  const currentSummary =
    currentIndex >= 0 ? (navigationPosts[currentIndex] ?? summary) : summary;
  const currentShortId = currentSummary?.short_id ?? shortId;
  const previousSummary =
    currentIndex > 0 ? navigationPosts[currentIndex - 1] : undefined;
  const nextSummary =
    currentIndex >= 0 && currentIndex < navigationPosts.length - 1
      ? navigationPosts[currentIndex + 1]
      : undefined;
  const canLoadNextPost = Boolean(
    currentIndex >= 0 &&
    currentIndex === navigationPosts.length - 1 &&
    navigationHasMore &&
    onLoadMore,
  );

  const commentsBlocked = Boolean(
    post?.access_guard && post.access_guard.passed === false,
  );

  useEffect(() => {
    commentsRef.current = comments;
  }, [comments]);

  const navigateTo = useCallback(
    (index: number, targetPosts = navigationPostsRef.current) => {
      const target = targetPosts[index];
      if (!target || index === currentIndexRef.current) return;

      latestPostRequest.current += 1;
      latestCommentsRequest.current += 1;
      commentsPromiseRef.current = null;
      currentIndexRef.current = index;
      setPost(undefined);
      setComments({ items: [], pinned: [] });
      setError(undefined);
      setCommentsError(undefined);
      setIsPostLoading(true);
      setIsCommentsLoading(true);
      setCurrentIndex(index);
    },
    [],
  );

  const navigatePrevious = useCallback(() => {
    const index = currentIndexRef.current;
    if (index > 0) navigateTo(index - 1);
  }, [navigateTo]);

  const navigateNext = useCallback(async () => {
    const index = currentIndexRef.current;
    const currentPosts = navigationPostsRef.current;
    if (index < 0) return;

    if (index < currentPosts.length - 1) {
      navigateTo(index + 1, currentPosts);
      return;
    }
    if (
      !navigationHasMoreRef.current ||
      isLoadingNextRef.current ||
      !onLoadMore
    ) {
      return;
    }

    isLoadingNextRef.current = true;
    try {
      const knownPostIds = new Set(
        navigationPostsRef.current.map((item) => item.short_id),
      );
      const result = await onLoadMore(knownPostIds);
      if (!result) return;

      navigationHasMoreRef.current = result.hasMore;
      setNavigationHasMore(result.hasMore);
      if (result.posts.length === 0) return;

      const existingIds = new Set(
        navigationPostsRef.current.map((item) => item.short_id),
      );
      const newPosts = result.posts.filter(
        (item) => !existingIds.has(item.short_id),
      );
      if (newPosts.length === 0) return;

      const mergedPosts = [...navigationPostsRef.current, ...newPosts];
      navigationPostsRef.current = mergedPosts;
      setNavigationPosts(mergedPosts);

      if (currentIndexRef.current === index) {
        navigateTo(index + 1, mergedPosts);
      }
    } finally {
      isLoadingNextRef.current = false;
    }
  }, [navigateTo, onLoadMore]);

  useEffect(() => {
    const controller = new AbortController();
    const requestId = ++latestPostRequest.current;
    setIsPostLoading(true);
    setIsCommentsLoading(true);
    setError(undefined);

    Promise.allSettled([
      getPost(currentShortId, controller.signal),
      loadEmojis(controller.signal),
    ])
      .then(([detailResult, emojiResult]) => {
        if (
          controller.signal.aborted ||
          requestId !== latestPostRequest.current
        ) {
          return;
        }

        if (detailResult.status === "rejected") {
          setPost(undefined);
          setError(describeError(detailResult.reason));
          setIsCommentsLoading(false);
          return;
        }

        setPost(detailResult.value);
        if (emojiResult.status === "fulfilled") {
          setEmojis(emojiResult.value);
        } else if (!isAbortError(emojiResult.reason)) {
          void showToast({
            style: Toast.Style.Failure,
            title: UI.post.emojiLoadFailedTitle,
            message: UI.post.emojiLoadFailedMessage,
          });
        }
      })
      .finally(() => {
        if (requestId === latestPostRequest.current) setIsPostLoading(false);
      });

    return () => controller.abort();
  }, [currentShortId, reloadKey]);

  useEffect(() => {
    if (!post || commentsBlocked) {
      latestCommentsRequest.current += 1;
      commentsPromiseRef.current = null;
      if (commentsBlocked) {
        setComments({ items: [], pinned: [] });
        setIsCommentsLoading(false);
      }
      return;
    }

    const controller = new AbortController();
    const requestId = ++latestCommentsRequest.current;
    setIsCommentsLoading(true);
    setCommentsError(undefined);

    const request = fetchAllReplies(currentShortId, controller.signal);
    commentsPromiseRef.current = request;
    request
      .then((result) => {
        if (
          controller.signal.aborted ||
          requestId !== latestCommentsRequest.current
        ) {
          return;
        }
        setComments(result);
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          requestId !== latestCommentsRequest.current
        ) {
          return;
        }
        const message = describeError(reason);
        const hasExistingComments =
          commentsRef.current.items.length > 0 ||
          commentsRef.current.pinned.length > 0;
        if (hasExistingComments) {
          void showFailureToast(reason, {
            title: UI.comments.refreshFailed,
            message,
          });
          return;
        }
        setCommentsError(message);
      })
      .finally(() => {
        if (commentsPromiseRef.current === request) {
          commentsPromiseRef.current = null;
        }
        if (requestId === latestCommentsRequest.current) {
          setIsCommentsLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (commentsPromiseRef.current === request) {
        commentsPromiseRef.current = null;
      }
    };
  }, [commentsBlocked, currentShortId, post?.short_id, reloadKey]);

  const waitForComments = useCallback(async () => {
    const pending = commentsPromiseRef.current;
    const result = pending
      ? await pending
      : await fetchAllReplies(currentShortId);
    return flattenDisplayTree(
      buildCommentDisplayTree(result.items, result.pinned),
    );
  }, [currentShortId]);

  const avatarUrls = useMemo(() => {
    const urls = new Set<string>();
    if (post?.author?.avatar_url) urls.add(post.author.avatar_url);
    if (post?.author?.is_pro) urls.add(PRO_ICON_URL);
    for (const reward of post?.rewards ?? []) {
      if (reward.user?.avatar_url) urls.add(reward.user.avatar_url);
    }
    for (const url of collectCommentAvatarUrls(comments)) urls.add(url);
    return [...urls];
  }, [comments, post]);

  useEffect(() => {
    if (avatarUrls.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;
    loadCircularAvatars(avatarUrls, controller.signal)
      .then((loaded) => {
        if (cancelled || Object.keys(loaded).length === 0) return;
        setAvatarSources((previous) => ({ ...previous, ...loaded }));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [avatarUrls]);

  const resolvedAvatarSources = useMemo(() => {
    const result: Record<string, string> = {};
    for (const url of avatarUrls) {
      const source = avatarSources[url] ?? getCachedAvatar(url);
      if (source) result[url] = source;
    }
    return result;
  }, [avatarSources, avatarUrls]);

  const title =
    post?.title?.trim() ||
    currentSummary?.title?.trim() ||
    UI.post.detailsTitle;
  const hasTitle = Boolean(
    post?.title?.trim() || currentSummary?.title?.trim(),
  );
  const url = post
    ? postUrl(post)
    : currentSummary
      ? postUrl(currentSummary)
      : SITE_URL;
  const postAuthorId = post?.author?.id ?? currentSummary?.author?.id;
  const basePost = post ?? currentSummary;
  const path = basePost ? postPath(basePost) : "";
  const isSelf = Boolean(auth.user && post?.author?.id === auth.user.id);
  const isAnonymousAuthor = Boolean(post?.is_anonymous_author);
  const existingReward = auth.user
    ? findRewardByUser(post?.rewards, auth.user.id)
    : undefined;
  const nodeEmojis = useMemo(
    () => recommendedEmojis(post?.node.main_emojis, post?.node.sub_emojis),
    [post?.node.main_emojis, post?.node.sub_emojis],
  );
  const canReactPost = Boolean(
    auth.user &&
    post &&
    !commentsBlocked &&
    !isAnonymousAuthor &&
    post.author?.id &&
    post.node?.id &&
    path,
  );
  const canRewardPost = Boolean(
    auth.user && post && !commentsBlocked && !isSelf && !existingReward,
  );
  const displayComments = useMemo(
    () => buildCommentDisplayTree(comments.items, comments.pinned),
    [comments.items, comments.pinned],
  );
  const flattened = useMemo(
    () => flattenDisplayTree(displayComments),
    [displayComments],
  );
  const plainText = useMemo(
    () => buildCommentsPlainText(flattened, postAuthorId),
    [flattened, postAuthorId],
  );
  const hasCommentTargets = useMemo(() => {
    if (!auth.user || !post || commentsBlocked) return false;
    const userId = auth.user.id;

    return flattened.some(({ comment }) => {
      if (comment.is_deleted) return false;
      const isCommentSelf = Boolean(
        comment.author?.id && comment.author.id === userId,
      );
      const existingCommentReward = findRewardByUser(comment.rewards, userId);
      const canReactComment = Boolean(
        comment.author?.id &&
        basePost?.node.id &&
        path &&
        nodeEmojis.length > 0,
      );
      const canRewardComment = Boolean(
        comment.author && !isCommentSelf && !existingCommentReward,
      );
      return canReactComment || canRewardComment;
    });
  }, [
    auth.user,
    basePost?.node.id,
    commentsBlocked,
    flattened,
    nodeEmojis.length,
    path,
    post,
  ]);
  const hasReplyableComments = useMemo(
    () => flattened.some(({ comment }) => !comment.is_deleted),
    [flattened],
  );
  const showInteractionAction = Boolean(
    auth.user &&
    post &&
    !commentsBlocked &&
    (canReactPost ||
      canRewardPost ||
      hasCommentTargets ||
      (!post.comments_closed && hasReplyableComments)),
  );
  const showRewardStatus = Boolean(
    post &&
    !commentsBlocked &&
    !canRewardPost &&
    ((!auth.user && !auth.isChecking) || isSelf || existingReward),
  );

  const markdown = useMemo(() => {
    if (error) return UI.post.loadFailed(error);
    if (!post) return UI.post.loading;

    let commentsMarkdown = "";
    if (!commentsBlocked) {
      if (commentsError) {
        commentsMarkdown = UI.comments.loadFailed(commentsError);
      } else if (isCommentsLoading && flattened.length === 0) {
        commentsMarkdown = UI.comments.loading;
      } else {
        commentsMarkdown = buildCommentsMarkdown(
          displayComments,
          emojis,
          resolvedAvatarSources,
          postAuthorId,
        );
      }
    }

    return buildMergedMarkdown(
      post,
      commentsMarkdown,
      emojis,
      resolvedAvatarSources,
    );
  }, [
    commentsBlocked,
    commentsError,
    displayComments,
    emojis,
    error,
    flattened.length,
    isCommentsLoading,
    post,
    postAuthorId,
    resolvedAvatarSources,
  ]);

  const refresh = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  if (isPostLoading && !post && !error) {
    return (
      <FullscreenLoadingView
        {...(showNavigationTitle ? { navigationTitle: title } : {})}
        title={UI.post.loading}
      />
    );
  }

  return (
    <Detail
      key={currentShortId}
      isLoading={isPostLoading}
      {...(showNavigationTitle ? { navigationTitle: title } : {})}
      markdown={markdown}
      actions={
        <ActionPanel>
          {error ? (
            <Action
              title={UI.common.retry}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          ) : null}
          {post && showInteractionAction ? (
            <Action.Push
              title={UI.interactions.open}
              icon={Icon.Emoji}
              target={
                <InteractionTargetsView
                  auth={auth}
                  emojis={emojis}
                  post={post}
                  comments={flattened}
                  commentsLoading={isCommentsLoading}
                  nodeEmojis={nodeEmojis}
                  avatarSources={resolvedAvatarSources}
                  postPath={path}
                  postAuthorId={postAuthorId}
                  waitForComments={waitForComments}
                  commentsError={commentsError}
                  onRetryComments={refresh}
                  onChanged={refresh}
                />
              }
            />
          ) : null}
          {post && !commentsBlocked && !post.comments_closed ? (
            auth.user ? (
              <Action.Push
                title={UI.comments.write}
                icon={Icon.Pencil}
                target={
                  <CommentForm
                    shortId={post.short_id}
                    postTitle={post.title}
                    onCreated={refresh}
                  />
                }
              />
            ) : (
              <Action
                title={UI.comments.signInToComment}
                icon={Icon.Pencil}
                onAction={auth.login}
              />
            )
          ) : null}
          {post && !commentsBlocked && post.comments_closed ? (
            <Action
              title={UI.comments.closed}
              icon={Icon.Lock}
              onAction={() =>
                void showToast({
                  style: Toast.Style.Failure,
                  title: UI.comments.closed,
                })
              }
            />
          ) : null}
          {post && canRewardPost ? (
            <Action.Push
              title={UI.post.reward}
              icon={Icon.Gift}
              target={
                <RewardForm
                  target={{
                    type: "post",
                    id: post.id,
                    label: UI.post.targetLabel(
                      post.title?.trim() || post.short_id,
                    ),
                  }}
                  path={path || undefined}
                  isSelf={isSelf}
                  existingReward={existingReward}
                  onRewarded={() => refresh()}
                />
              }
            />
          ) : null}
          {!commentsBlocked && flattened.length > 0 ? (
            <Action.CopyToClipboard
              title={UI.comments.copyAll}
              content={plainText}
              icon={Icon.CopyClipboard}
            />
          ) : null}
          <Action.OpenInBrowser
            title={UI.common.openOn2Libra}
            url={url}
            icon={Icon.Globe}
          />
          <Action.CopyToClipboard
            title={UI.common.copyLink}
            content={url}
            icon={Icon.Link}
          />
          {hasTitle ? (
            <Action.CopyToClipboard
              title={UI.post.copyTitle}
              content={title}
              icon={Icon.CopyClipboard}
            />
          ) : null}
          {!error ? (
            <Action
              title={UI.common.refresh}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          ) : null}
          <Action.Push
            title={UI.common.about}
            icon={Icon.Info}
            target={<AboutView />}
          />
          {showRewardStatus ? (
            <ActionPanel.Section title={UI.post.reward}>
              {!auth.user ? (
                <Action
                  title={UI.post.signInToReward}
                  icon={Icon.Gift}
                  onAction={auth.login}
                />
              ) : isSelf ? (
                <Action
                  title={UI.post.rewardOwnPostUnavailable}
                  icon={Icon.Lock}
                  onAction={() =>
                    void showToast({
                      style: Toast.Style.Failure,
                      title: UI.rewards.cannotRewardSelf,
                    })
                  }
                />
              ) : existingReward ? (
                <Action
                  title={
                    existingReward.amount !== undefined
                      ? UI.interactions.rewardedAmount(existingReward.amount)
                      : UI.interactions.rewarded
                  }
                  icon={Icon.CheckCircle}
                  onAction={() =>
                    void showToast({
                      style: Toast.Style.Failure,
                      title: UI.rewards.alreadyRewarded,
                    })
                  }
                />
              ) : null}
            </ActionPanel.Section>
          ) : null}
          {previousSummary || nextSummary || canLoadNextPost ? (
            <ActionPanel.Section title={UI.post.navigationSection}>
              {previousSummary ? (
                <Action
                  title={UI.post.previousPost}
                  icon={Icon.ArrowLeft}
                  shortcut={{ modifiers: [], key: "arrowLeft" }}
                  onAction={navigatePrevious}
                />
              ) : null}
              {nextSummary || canLoadNextPost ? (
                <Action
                  title={UI.post.nextPost}
                  icon={Icon.ArrowRight}
                  shortcut={{ modifiers: [], key: "arrowRight" }}
                  onAction={navigateNext}
                />
              ) : null}
            </ActionPanel.Section>
          ) : null}
        </ActionPanel>
      }
    />
  );
}
