import {
  Action,
  ActionPanel,
  Icon,
  Image,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  describeActionError,
  type Emoji,
  type PostDetail as PostDetailData,
  reactToReply,
  reactToTopic,
  type ReplyReactionPayload,
  type RewardRecord,
} from "../lib/api";
import { getCachedAvatar, isAllowedAvatarUrl } from "../lib/avatars";
import {
  authorLabel,
  commentFlatFloor,
  commentInteractionPath,
  commentLocatedFloor,
  commentPreview,
  commentReactionSummary,
  commentRoleTags,
  formatRelativeTime,
  reactionSummary,
} from "../lib/format";
import { createEmojiLookup, replaceEmojiShortcodes } from "../lib/emojis";
import {
  hasMyReaction,
  reactionEmojiValues,
  reactionActionTitle,
  recommendedEmojis,
  resolveReactionActive,
  toggleReactionState,
} from "../lib/reactions";
import { findRewardByUser } from "../lib/rewards";
import { UI } from "../lib/strings";
import type { AuthState } from "../lib/use-auth";
import type { FlattenedComment } from "./comment-content";
import { CommentForm } from "./comment-form";
import { confirmReactionAction, ReactionActions } from "./reaction-actions";
import { RewardForm } from "./reward-form";

interface InteractionTargetsViewProps {
  auth: AuthState;
  avatarSources: Record<string, string>;
  emojis: Emoji[];
  post: PostDetailData;
  comments: FlattenedComment[];
  commentsError?: string;
  commentsLoading?: boolean;
  nodeEmojis: string[];
  onChanged?: () => void | Promise<void>;
  onRetryComments?: () => void | Promise<void>;
  postAuthorId?: string;
  postPath: string;
  waitForComments?: () => Promise<FlattenedComment[]>;
}

function postIcon(post: PostDetailData, avatarSources: Record<string, string>) {
  const avatarUrl = post.author?.avatar_url;
  if (!avatarUrl) return post.author ? Icon.Person : Icon.EyeDisabled;
  if (!isAllowedAvatarUrl(avatarUrl)) return Icon.Person;
  const source = avatarSources[avatarUrl] ?? getCachedAvatar(avatarUrl);
  if (!source) return Icon.Person;
  return {
    source,
    mask: Image.Mask.Circle,
    fallback: Icon.Person,
  };
}

function commentIcon(
  comment: FlattenedComment["comment"],
  avatarSources: Record<string, string>,
) {
  if (comment.is_deleted) return Icon.XMarkCircle;
  const avatarUrl = comment.author?.avatar_url;
  if (!avatarUrl) return comment.author ? Icon.Person : Icon.EyeDisabled;
  if (!isAllowedAvatarUrl(avatarUrl)) return Icon.Person;
  const source = avatarSources[avatarUrl] ?? getCachedAvatar(avatarUrl);
  if (!source) return Icon.Person;
  return {
    source,
    mask: Image.Mask.Circle,
    fallback: Icon.Person,
  };
}

function commentLabel(
  item: Pick<FlattenedComment, "comment" | "floorPath">,
  postAuthorId?: string,
): string {
  const { comment, floorPath } = item;
  const roleTags = commentRoleTags(comment, postAuthorId);
  const tags = roleTags.length > 0 ? ` [${roleTags.join(" / ")}]` : "";
  return `${floorPath} · ${authorLabel(comment.author, true)}${tags}`;
}

export function InteractionTargetsView({
  auth,
  avatarSources,
  emojis,
  post,
  comments,
  commentsError,
  commentsLoading = false,
  nodeEmojis,
  onChanged,
  onRetryComments,
  postAuthorId,
  postPath,
  waitForComments,
}: InteractionTargetsViewProps) {
  const { pop } = useNavigation();
  const [postState, setPostState] = useState(post);
  const [items, setItems] = useState(comments);
  const [isLoadingComments, setIsLoadingComments] = useState(
    Boolean(commentsLoading && comments.length === 0),
  );
  const [loadCommentsError, setLoadCommentsError] = useState<string>();
  const commentsRequestId = useRef(0);
  const actionLock = useRef(false);
  const emojiLookup = useMemo(() => createEmojiLookup(emojis), [emojis]);

  useEffect(
    () => () => {
      commentsRequestId.current += 1;
    },
    [],
  );

  const loadComments = async (): Promise<void> => {
    if (!waitForComments) return;
    const requestId = ++commentsRequestId.current;
    setIsLoadingComments(true);
    setLoadCommentsError(undefined);

    try {
      const loaded = await waitForComments();
      if (requestId === commentsRequestId.current && loaded.length > 0) {
        setItems(loaded);
      }
    } catch (error) {
      if (requestId !== commentsRequestId.current) return;
      const message = describeActionError(error);
      setLoadCommentsError(message);
      void showFailureToast(error, {
        title: UI.comments.loadFailedTitle,
        message,
      });
    } finally {
      if (requestId === commentsRequestId.current) {
        setIsLoadingComments(false);
      }
    }
  };

  useEffect(() => {
    if (!commentsLoading || items.length > 0 || !waitForComments) {
      setIsLoadingComments(false);
      return;
    }
    void loadComments();
  }, [commentsLoading, items.length, waitForComments]);

  useEffect(() => {
    setItems(comments);
    if (comments.length > 0) {
      setLoadCommentsError(undefined);
    }
  }, [comments]);

  const postAuthorIdForPost = postState.author?.id;
  const postNodeId = postState.node?.id;
  const postTitle = replaceEmojiShortcodes(
    postState.title?.trim() || UI.common.untitled,
    emojiLookup,
  );
  const postTargetLabel = UI.post.targetLabel(
    replaceEmojiShortcodes(
      postState.title?.trim() || postState.short_id,
      emojiLookup,
    ),
  );
  const isPostSelf = Boolean(auth.user && postAuthorIdForPost === auth.user.id);
  const isAnonymousPost = Boolean(postState.is_anonymous_author);
  const existingPostReward = auth.user
    ? findRewardByUser(postState.rewards, auth.user.id)
    : undefined;
  const postReactionEmojis = recommendedEmojis(
    nodeEmojis,
    reactionEmojiValues(postState.my_reactions),
    reactionEmojiValues(postState.reactions_summary),
  );
  const postReactionActive = (emoji: string) =>
    hasMyReaction(postState.my_reactions, postState.reactions_summary, emoji);
  const canReactPost = Boolean(
    auth.user &&
    !isAnonymousPost &&
    postAuthorIdForPost &&
    postNodeId &&
    postPath &&
    postState.access_guard?.passed !== false,
  );
  const canRewardPost = Boolean(
    auth.user &&
    !isPostSelf &&
    postState.access_guard?.passed !== false &&
    !existingPostReward,
  );
  const canWriteComment = Boolean(
    !postState.comments_closed && postState.access_guard?.passed !== false,
  );

  const canReactComment = (comment: FlattenedComment["comment"]): boolean =>
    Boolean(
      auth.user &&
      !comment.is_deleted &&
      comment.author?.id &&
      postNodeId &&
      postPath &&
      nodeEmojis.length > 0,
    );

  const notifyChanged = () => {
    void Promise.resolve(onChanged?.()).catch(() => undefined);
  };

  const retryComments = () => {
    setLoadCommentsError(undefined);
    if (onRetryComments) {
      void Promise.resolve(onRetryComments()).catch((error) => {
        const message = describeActionError(error);
        setLoadCommentsError(message);
        void showFailureToast(error, {
          title: UI.comments.loadFailedTitle,
          message,
        });
      });
      return;
    }
    void loadComments();
  };

  const handlePostRewarded = (record: RewardRecord | null): void => {
    if (record && auth.user) {
      const localRecord: RewardRecord = {
        ...record,
        user_id: record.user_id ?? auth.user.id,
      };
      setPostState((previous) => {
        if (findRewardByUser(previous.rewards, auth.user?.id) !== undefined) {
          return previous;
        }
        return {
          ...previous,
          rewards: [...(previous.rewards ?? []), localRecord],
        };
      });
    }
    notifyChanged();
  };

  const handleCommentRewarded = (
    commentId: string,
    record: RewardRecord | null,
  ): void => {
    if (record && auth.user) {
      const localRecord: RewardRecord = {
        ...record,
        user_id: record.user_id ?? auth.user.id,
      };
      setItems((previous) =>
        previous.map((item) => {
          if (
            item.comment.id !== commentId ||
            findRewardByUser(item.comment.rewards, auth.user?.id) !== undefined
          ) {
            return item;
          }
          return {
            ...item,
            comment: {
              ...item.comment,
              rewards: [...(item.comment.rewards ?? []), localRecord],
            },
          };
        }),
      );
    }
    notifyChanged();
  };

  const handlePostReaction = async (emoji: string): Promise<void> => {
    if (
      !postAuthorIdForPost ||
      !postNodeId ||
      !postPath ||
      actionLock.current
    ) {
      return;
    }

    const wasActive = postReactionActive(emoji);
    actionLock.current = true;

    try {
      const confirmed = await confirmReactionAction({
        active: wasActive,
        emoji,
        isSelf: isPostSelf,
        target: "post",
        targetLabel: postTargetLabel,
      });
      if (!confirmed) return;

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: UI.reactions.adding,
        message: emoji,
      });

      try {
        const result = await reactToTopic(postState.short_id, {
          emoji,
          recUserId: postAuthorIdForPost,
          path: postPath,
          postTitle: (postState.title ?? "").slice(0, 500),
          nodeId: postNodeId,
        });
        const active = resolveReactionActive(result, !wasActive);
        setPostState((previous) => {
          if (
            hasMyReaction(
              previous.my_reactions,
              previous.reactions_summary,
              emoji,
            ) === active
          ) {
            return previous;
          }
          const toggled = toggleReactionState(
            previous.reactions_summary,
            previous.my_reactions,
            emoji,
          );
          return {
            ...previous,
            reactions_summary: toggled.summary,
            my_reactions: toggled.myReactions,
          };
        });
        toast.style = Toast.Style.Success;
        toast.title = active
          ? UI.reactions.added(emoji)
          : UI.reactions.removed(emoji);
        toast.message = undefined;
        notifyChanged();
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = UI.reactions.failed;
        toast.message = describeActionError(error);
        notifyChanged();
      }
    } finally {
      actionLock.current = false;
    }
  };

  const handleCommentReaction = async (
    commentId: string,
    emoji: string,
  ): Promise<void> => {
    if (actionLock.current) return;
    const entry = items.find((item) => item.comment.id === commentId);
    if (
      !entry ||
      !canReactComment(entry.comment) ||
      !postNodeId ||
      !entry.comment.author
    ) {
      return;
    }

    const author = entry.comment.author;
    const comment = entry.comment;
    const locatedFloor = commentLocatedFloor(comment);
    const flatFloor = commentFlatFloor(comment);
    const wasActive = hasMyReaction(
      comment.my_reactions,
      comment.reactions_summary ?? comment.reactions,
      emoji,
    );
    const payload: ReplyReactionPayload = {
      emoji,
      recUserId: author.id,
      path: commentInteractionPath(
        postPath,
        comment.id,
        locatedFloor,
        flatFloor,
      ),
      comment: (comment.content ?? "").slice(0, 2_000),
      locatedFloor,
      ...(flatFloor !== undefined ? { flatFloor } : {}),
      nodeId: postNodeId,
    };
    const isSelf = author.id === auth.user?.id;
    const targetLabel = UI.interactions.targetLabel(
      commentLabel(entry, postAuthorId),
    );

    actionLock.current = true;

    try {
      const confirmed = await confirmReactionAction({
        active: wasActive,
        emoji,
        isSelf,
        target: "comment",
        targetLabel,
      });
      if (!confirmed) return;

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: UI.reactions.adding,
        message: emoji,
      });

      try {
        const result = await reactToReply(comment.id, payload);
        const active = resolveReactionActive(result, !wasActive);
        setItems((previous) =>
          previous.map((item) => {
            if (item.comment.id !== commentId) return item;
            if (
              hasMyReaction(
                item.comment.my_reactions,
                item.comment.reactions_summary ?? item.comment.reactions,
                emoji,
              ) === active
            ) {
              return item;
            }
            const toggled = toggleReactionState(
              item.comment.reactions_summary ?? item.comment.reactions,
              item.comment.my_reactions,
              emoji,
            );
            return {
              ...item,
              comment: {
                ...item.comment,
                reactions_summary: toggled.summary,
                reactions: toggled.summary,
                my_reactions: toggled.myReactions,
              },
            };
          }),
        );

        toast.style = Toast.Style.Success;
        toast.title = active
          ? UI.reactions.added(emoji)
          : UI.reactions.removed(emoji);
        toast.message = undefined;
        notifyChanged();
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = UI.reactions.failed;
        toast.message = describeActionError(error);
        notifyChanged();
      }
    } finally {
      actionLock.current = false;
    }
  };

  const postReactionBadge = reactionSummary(postState.reactions_summary);
  const resolvedCommentsError = commentsError ?? loadCommentsError;

  return (
    <List
      navigationTitle={UI.interactions.navigationTitle}
      searchBarPlaceholder={UI.interactions.searchPlaceholder}
      isLoading={isLoadingComments}
    >
      <List.Item
        key="post"
        id="post"
        icon={postIcon(postState, avatarSources)}
        title={postTitle}
        subtitle={`${UI.interactions.postKind} · ${authorLabel(postState.author)} · ${formatRelativeTime(postState.created_at)}`}
        accessories={[
          ...(postReactionBadge !== UI.common.none
            ? [{ text: postReactionBadge }]
            : []),
          ...(existingPostReward
            ? [
                {
                  text:
                    existingPostReward.amount !== undefined
                      ? UI.interactions.rewardedAmount(
                          existingPostReward.amount,
                        )
                      : UI.interactions.rewarded,
                },
              ]
            : []),
        ]}
        keywords={[
          postState.author?.username,
          postState.node?.name,
          postState.node?.slug,
          ...(postState.tags ?? []).map((tag) => tag.name),
        ].filter((value): value is string => Boolean(value))}
        actions={
          <ActionPanel>
            {canReactPost ? (
              <ReactionActions
                emojis={postReactionEmojis}
                isActive={postReactionActive}
                getTitle={(emoji) =>
                  reactionActionTitle(
                    "post",
                    emoji,
                    postReactionActive(emoji),
                    isPostSelf,
                  )
                }
                onSelect={handlePostReaction}
              />
            ) : null}
            {canRewardPost ? (
              <Action.Push
                title={UI.interactions.reward}
                icon={Icon.Gift}
                target={
                  <RewardForm
                    target={{
                      type: "post",
                      id: postState.id,
                      label: postTargetLabel,
                    }}
                    path={postPath || undefined}
                    isSelf={isPostSelf}
                    existingReward={existingPostReward}
                    onRewarded={handlePostRewarded}
                    popCount={2}
                  />
                }
              />
            ) : null}
            {canWriteComment ? (
              auth.user ? (
                <Action.Push
                  title={UI.comments.write}
                  icon={Icon.Pencil}
                  target={
                    <CommentForm
                      shortId={postState.short_id}
                      postTitle={postTitle}
                      popCount={2}
                      onCreated={onChanged}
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
            {postState.content?.trim() ? (
              <Action.CopyToClipboard
                title={UI.interactions.copyContent}
                content={postState.content}
                icon={Icon.CopyClipboard}
              />
            ) : null}
          </ActionPanel>
        }
      />
      {isLoadingComments ? (
        <List.Item
          key="comments-loading"
          id="comments-loading"
          icon={Icon.CircleProgress}
          title={UI.comments.loading}
        />
      ) : null}
      {resolvedCommentsError && !isLoadingComments ? (
        <List.Item
          key="comments-error"
          id="comments-error"
          icon={Icon.Warning}
          title={UI.comments.loadFailedTitle}
          subtitle={resolvedCommentsError}
          actions={
            <ActionPanel>
              <Action
                title={UI.common.retry}
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={retryComments}
              />
            </ActionPanel>
          }
        />
      ) : null}
      {items.map((item) => {
        const { comment, floorPath, isPinned } = item;
        const label = commentLabel(item, postAuthorId);
        const commentReactionBadge = commentReactionSummary(comment);
        const reactionEmojis = recommendedEmojis(
          nodeEmojis,
          reactionEmojiValues(comment.my_reactions),
          reactionEmojiValues(comment.reactions_summary ?? comment.reactions),
        );
        const isSelf = Boolean(
          auth.user && comment.author?.id === auth.user.id,
        );
        const existingReward = auth.user
          ? findRewardByUser(comment.rewards, auth.user.id)
          : undefined;
        const canReward = Boolean(
          auth.user &&
          !comment.is_deleted &&
          comment.author &&
          !isSelf &&
          !existingReward,
        );
        const reactionActive = (emoji: string) =>
          hasMyReaction(
            comment.my_reactions,
            comment.reactions_summary ?? comment.reactions,
            emoji,
          );

        return (
          <List.Item
            key={comment.id}
            id={comment.id}
            icon={commentIcon(comment, avatarSources)}
            title={`${isPinned ? "📌 " : ""}${label}`}
            subtitle={commentPreview(comment, emojiLookup)}
            accessories={[
              ...(commentReactionBadge !== UI.common.none
                ? [{ text: commentReactionBadge }]
                : []),
              ...(existingReward
                ? [
                    {
                      text:
                        existingReward.amount !== undefined
                          ? UI.interactions.rewardedAmount(
                              existingReward.amount,
                            )
                          : UI.interactions.rewarded,
                    },
                  ]
                : []),
            ]}
            keywords={[comment.author?.username, floorPath].filter(
              (value): value is string => Boolean(value),
            )}
            actions={
              <ActionPanel>
                {canReactComment(comment) ? (
                  <ReactionActions
                    emojis={reactionEmojis}
                    isActive={reactionActive}
                    getTitle={(emoji) =>
                      reactionActionTitle(
                        "comment",
                        emoji,
                        reactionActive(emoji),
                        isSelf,
                      )
                    }
                    onSelect={(emoji) =>
                      handleCommentReaction(comment.id, emoji)
                    }
                  />
                ) : null}
                {canReward ? (
                  <Action.Push
                    title={UI.interactions.reward}
                    icon={Icon.Gift}
                    target={
                      <RewardForm
                        target={{
                          type: "comment",
                          id: comment.id,
                          label: UI.interactions.targetLabel(label),
                          content: comment.content?.trim()
                            ? replaceEmojiShortcodes(
                                comment.content.trim(),
                                emojiLookup,
                              )
                            : undefined,
                        }}
                        path={
                          commentInteractionPath(
                            postPath,
                            comment.id,
                            commentLocatedFloor(comment),
                            commentFlatFloor(comment),
                          ) || undefined
                        }
                        isSelf={isSelf}
                        existingReward={existingReward}
                        onRewarded={(record) =>
                          handleCommentRewarded(comment.id, record)
                        }
                        popCount={2}
                      />
                    }
                  />
                ) : null}
                {!comment.is_deleted &&
                !postState.comments_closed &&
                postState.access_guard?.passed !== false ? (
                  auth.user ? (
                    <Action.Push
                      title={UI.comments.reply}
                      icon={Icon.Reply}
                      target={
                        <CommentForm
                          shortId={postState.short_id}
                          postTitle={postTitle}
                          replyTarget={{
                            id: comment.id,
                            depth: item.depth,
                            floorLabel: floorPath,
                            authorName: comment.author?.username,
                            preview: commentPreview(comment, emojiLookup),
                            parentId:
                              item.replyParentId ??
                              comment.parent?.id ??
                              comment.parent_id ??
                              undefined,
                          }}
                          popCount={2}
                          onCreated={onChanged}
                        />
                      }
                    />
                  ) : (
                    <Action
                      title={UI.comments.signInToReply}
                      icon={Icon.Reply}
                      onAction={auth.login}
                    />
                  )
                ) : null}
                {!comment.is_deleted && comment.content ? (
                  <Action.CopyToClipboard
                    title={UI.interactions.copyContent}
                    content={comment.content}
                    icon={Icon.CopyClipboard}
                  />
                ) : null}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
