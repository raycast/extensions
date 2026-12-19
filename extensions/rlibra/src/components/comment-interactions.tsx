import {
  Action,
  ActionPanel,
  Icon,
  Image,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useRef, useState } from "react";

import {
  describeActionError,
  reactToReply,
  type ReplyReactionPayload,
  type RewardRecord,
} from "../lib/api";
import {
  authorLabel,
  commentFlatFloor,
  commentInteractionPath,
  commentLocatedFloor,
  commentPreview,
  commentReactionSummary,
  commentRoleTags,
} from "../lib/format";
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
import type { FlattenedComment } from "./comment-list";
import { confirmReactionAction, ReactionActions } from "./reaction-actions";
import { RewardForm } from "./reward-form";

interface CommentInteractionsViewProps {
  auth: AuthState;
  comments: FlattenedComment[];
  nodeEmojis: string[];
  nodeId?: string;
  onChanged?: () => Promise<FlattenedComment[]>;
  postAuthorId?: string;
  postPath: string;
}

function commentIcon(comment: FlattenedComment["comment"]) {
  if (comment.is_deleted) return Icon.XMarkCircle;
  const avatarUrl = comment.author?.avatar_url;
  if (!avatarUrl) return comment.author ? Icon.Person : Icon.EyeDisabled;
  return {
    source: avatarUrl,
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

export function CommentInteractionsView({
  auth,
  comments,
  nodeEmojis,
  nodeId,
  onChanged,
  postAuthorId,
  postPath,
}: CommentInteractionsViewProps) {
  const { pop } = useNavigation();
  const [items, setItems] = useState(comments);
  const actionLock = useRef(false);

  const canReact = (comment: FlattenedComment["comment"]): boolean =>
    Boolean(
      auth.user &&
      !comment.is_deleted &&
      comment.author?.id &&
      nodeId &&
      postPath &&
      nodeEmojis.length > 0,
    );

  const refreshItems = async (): Promise<void> => {
    const refreshed = await onChanged?.();
    if (refreshed) setItems(refreshed);
  };

  const handleRewarded = (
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
    void refreshItems().catch(() => undefined);
  };

  const handleReaction = async (
    commentId: string,
    emoji: string,
  ): Promise<void> => {
    if (actionLock.current) return;
    const entry = items.find((item) => item.comment.id === commentId);
    if (
      !entry ||
      !canReact(entry.comment) ||
      !nodeId ||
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
      nodeId,
    };
    const isSelf = author.id === auth.user?.id;
    const targetLabel = UI.commentInteractions.targetLabel(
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
        void refreshItems().catch(() => undefined);
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = UI.reactions.failed;
        toast.message = describeActionError(error);
        void refreshItems().catch(() => undefined);
      }
    } finally {
      actionLock.current = false;
    }
  };

  return (
    <List
      navigationTitle={UI.commentInteractions.navigationTitle}
      searchBarPlaceholder={UI.commentInteractions.searchPlaceholder}
    >
      {items.length === 0 ? (
        <List.EmptyView
          icon={Icon.SpeechBubble}
          title={UI.commentInteractions.empty}
        />
      ) : (
        items.map((item) => {
          const { comment, floorPath, isPinned } = item;
          const label = commentLabel(item, postAuthorId);
          const reactionSummary = commentReactionSummary(comment);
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
              icon={commentIcon(comment)}
              title={`${isPinned ? "📌 " : ""}${label}`}
              subtitle={commentPreview(comment)}
              accessories={[
                ...(reactionSummary !== UI.common.none
                  ? [{ text: reactionSummary }]
                  : []),
                ...(existingReward
                  ? [
                      {
                        text:
                          existingReward.amount !== undefined
                            ? UI.commentInteractions.rewardedAmount(
                                existingReward.amount,
                              )
                            : UI.commentInteractions.rewarded,
                      },
                    ]
                  : []),
              ]}
              keywords={[comment.author?.username, floorPath].filter(
                (value): value is string => Boolean(value),
              )}
              actions={
                <ActionPanel>
                  {canReact(comment) ? (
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
                      onSelect={(emoji) => handleReaction(comment.id, emoji)}
                    />
                  ) : null}
                  {canReward ? (
                    <Action.Push
                      title={UI.commentInteractions.reward}
                      icon={Icon.Gift}
                      target={
                        <RewardForm
                          target={{
                            type: "comment",
                            id: comment.id,
                            label: UI.commentInteractions.targetLabel(label),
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
                            handleRewarded(comment.id, record)
                          }
                          popCount={2}
                        />
                      }
                    />
                  ) : null}
                  {!comment.is_deleted && comment.content ? (
                    <Action.CopyToClipboard
                      title={UI.commentInteractions.copyComment}
                      content={comment.content}
                      icon={Icon.CopyClipboard}
                    />
                  ) : null}
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
