import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Image,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  type Emoji,
  type PostDetail as PostDetailData,
  type PostSummary,
  type RewardRecord,
  describeActionError,
  describeError,
  getPost,
  reactToTopic,
} from "../lib/api";
import { SITE_URL } from "../lib/constants";
import { loadEmojis } from "../lib/emojis";
import {
  accessGuardLabel,
  authorLabel,
  authorRoleTag,
  formatDate,
  postPath,
  postTypeLabel,
  postUrl,
  PRO_ICON_URL,
  renderReactionBar,
  renderMarkdown,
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
import { AboutView } from "./about";
import { CommentListView } from "./comment-list";
import { FullscreenLoadingView } from "./fullscreen-loading";
import { confirmReactionAction, ReactionActions } from "./reaction-actions";
import { RewardForm } from "./reward-form";

interface PostDetailViewProps {
  auth: AuthState;
  shortId: string;
  summary?: PostSummary;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

function buildMarkdown(post: PostDetailData, emojis: Emoji[]): string {
  const title = post.title?.trim() || UI.common.untitled;
  const attribution = UI.post.attribution(postUrl(post));

  if (post.access_guard && post.access_guard.passed === false) {
    const heading =
      post.access_guard.type === "guardian" && !post.title?.trim()
        ? UI.post.guardianOnlyHeading
        : title;
    return `# ${heading}

> ${accessGuardLabel(post.access_guard)}

${UI.post.accessDenied}${attribution}`;
  }

  const content = post.content?.trim();
  const body = content ? renderMarkdown(content, emojis) : UI.post.emptyContent;
  const reactions = `\n\n${renderReactionBar(post.reactions_summary)}`;
  return `# ${title}\n\n${body}${reactions}${attribution}`;
}

export function PostDetailView({
  auth,
  shortId,
  summary,
}: PostDetailViewProps) {
  const [post, setPost] = useState<PostDetailData>();
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const actionLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(undefined);

    Promise.allSettled([
      getPost(shortId, controller.signal),
      loadEmojis(controller.signal),
    ])
      .then(([detailResult, emojiResult]) => {
        if (controller.signal.aborted) return;

        if (detailResult.status === "rejected") {
          setPost(undefined);
          setError(describeError(detailResult.reason));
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
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [shortId, reloadKey]);

  const title =
    post?.title?.trim() || summary?.title?.trim() || UI.post.detailsTitle;
  const hasTitle = Boolean(post?.title?.trim() || summary?.title?.trim());
  const url = post ? postUrl(post) : summary ? postUrl(summary) : SITE_URL;
  const commentCount = post?.comment_count ?? summary?.comment_count ?? 0;
  const postAuthorId = post?.author?.id ?? summary?.author?.id;
  const commentsBlocked = Boolean(
    post?.access_guard && post.access_guard.passed === false,
  );
  const roleTag = authorRoleTag(post?.author?.role);
  const authorBadges = post?.author?.equipped_badges ?? [];
  const hasAuthorIdentity = Boolean(
    post?.author?.is_pro || authorBadges.length > 0 || roleTag,
  );
  const basePost = post ?? summary;
  const path = basePost ? postPath(basePost) : "";
  const postTargetLabel = post
    ? UI.post.targetLabel(post.title.trim() || post.short_id)
    : "";
  const isSelf = Boolean(auth.user && post?.author?.id === auth.user.id);
  const isAnonymousAuthor = Boolean(post?.is_anonymous_author);
  const existingReward = auth.user
    ? findRewardByUser(post?.rewards, auth.user.id)
    : undefined;
  const nodeEmojis = useMemo(
    () => recommendedEmojis(post?.node.main_emojis, post?.node.sub_emojis),
    [post?.node.main_emojis, post?.node.sub_emojis],
  );
  const availablePostEmojis = useMemo(
    () =>
      recommendedEmojis(
        post?.node.main_emojis,
        post?.node.sub_emojis,
        reactionEmojiValues(post?.reactions_summary),
        reactionEmojiValues(post?.my_reactions),
      ),
    [
      post?.my_reactions,
      post?.node.main_emojis,
      post?.node.sub_emojis,
      post?.reactions_summary,
    ],
  );
  const canInteract = Boolean(
    auth.user &&
    post &&
    !commentsBlocked &&
    post.access_guard?.passed !== false,
  );
  const canReact = Boolean(
    canInteract &&
    !isAnonymousAuthor &&
    post?.author?.id &&
    post.node?.id &&
    path,
  );

  const markdown = useMemo(() => {
    if (error) return UI.post.loadFailed(error);
    if (!post) return UI.post.loading;
    return buildMarkdown(post, emojis);
  }, [emojis, error, post]);

  const metadata = post ? (
    <Detail.Metadata>
      <Detail.Metadata.Label
        title={UI.post.metadataAuthor}
        text={authorLabel(post.author, true)}
        icon={
          post.author?.avatar_url
            ? {
                source: post.author.avatar_url,
                mask: Image.Mask.Circle,
                fallback: Icon.Person,
              }
            : post.author
              ? Icon.Person
              : Icon.EyeDisabled
        }
      />
      {hasAuthorIdentity ? (
        <Detail.Metadata.TagList title={UI.post.metadataIdentity}>
          {post.author?.is_pro ? (
            <Detail.Metadata.TagList.Item
              icon={{
                source: PRO_ICON_URL,
                fallback: Icon.Star,
              }}
            />
          ) : null}
          {authorBadges.map((equipped, index) => {
            const badge = equipped.badge;
            const iconUrl = badge?.icon_url ?? badge?.icon_url_large;
            if (!iconUrl) return null;

            return (
              <Detail.Metadata.TagList.Item
                key={equipped.id ?? `${badge?.code ?? "badge"}-${index}`}
                icon={{
                  source: iconUrl,
                  fallback: Icon.Star,
                }}
                text={badge?.name}
              />
            );
          })}
          {roleTag ? <Detail.Metadata.TagList.Item text={roleTag} /> : null}
        </Detail.Metadata.TagList>
      ) : null}
      <Detail.Metadata.Label
        title={UI.post.metadataNode}
        text={
          post.node
            ? `${post.node.name} (${post.node.slug})`
            : UI.common.unknownNode
        }
        icon={Icon.Globe}
      />
      {post.tags?.length ? (
        <Detail.Metadata.Label
          title={UI.post.metadataTags}
          text={post.tags.map((tag) => tag.name).join(UI.post.tagSeparator)}
          icon={Icon.Tag}
        />
      ) : null}
      <Detail.Metadata.Label
        title={UI.post.metadataPublished}
        text={formatDate(post.created_at)}
        icon={Icon.Clock}
      />
      <Detail.Metadata.Label
        title={UI.post.metadataViewsComments}
        text={`${post.views ?? 0} / ${post.comment_count ?? 0}`}
        icon={Icon.Eye}
      />
      <Detail.Metadata.Label
        title={UI.post.metadataType}
        text={postTypeLabel(post.type)}
        icon={Icon.Document}
      />
      {post.access_guard && post.access_guard.passed === false ? (
        <Detail.Metadata.Label
          title={UI.post.metadataAccessRestriction}
          text={accessGuardLabel(post.access_guard)}
          icon={Icon.XMarkCircle}
        />
      ) : null}
      {existingReward ? (
        <Detail.Metadata.Label
          title={UI.post.metadataMyReward}
          text={
            existingReward.amount !== undefined
              ? UI.common.coins(existingReward.amount)
              : UI.post.rewarded
          }
          icon={Icon.Gift}
        />
      ) : null}
    </Detail.Metadata>
  ) : undefined;

  const refresh = () => setReloadKey((value) => value + 1);

  const handleRewarded = (record: RewardRecord | null): void => {
    if (record && auth.user) {
      const localRecord: RewardRecord = {
        ...record,
        user_id: record.user_id ?? auth.user.id,
      };
      setPost((previous) => {
        if (
          !previous ||
          findRewardByUser(previous.rewards, auth.user?.id) !== undefined
        ) {
          return previous;
        }
        return {
          ...previous,
          rewards: [...(previous.rewards ?? []), localRecord],
        };
      });
    }
    refresh();
  };

  const handleReact = async (emoji: string): Promise<void> => {
    if (!post?.author?.id || !post.node?.id || !path || actionLock.current) {
      return;
    }

    const wasActive = hasMyReaction(
      post.my_reactions,
      post.reactions_summary,
      emoji,
    );
    actionLock.current = true;

    try {
      const confirmed = await confirmReactionAction({
        active: wasActive,
        emoji,
        isSelf,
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
        const result = await reactToTopic(shortId, {
          emoji,
          recUserId: post.author.id,
          path,
          postTitle: (post.title ?? "").slice(0, 500),
          nodeId: post.node.id,
        });
        const active = resolveReactionActive(result, !wasActive);
        setPost((previous) => {
          if (!previous) return previous;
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
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = UI.reactions.failed;
        toast.message = describeActionError(error);
        setReloadKey((value) => value + 1);
      }
    } finally {
      actionLock.current = false;
    }
  };

  if (isLoading && !post && !error) {
    return (
      <FullscreenLoadingView navigationTitle={title} title={UI.post.loading} />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={title}
      markdown={markdown}
      metadata={metadata}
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
          {!commentsBlocked ? (
            <Action.Push
              title={UI.post.viewComments(commentCount)}
              icon={Icon.SpeechBubble}
              target={
                <CommentListView
                  auth={auth}
                  shortId={shortId}
                  postUrl={url}
                  postPath={path}
                  commentCount={commentCount}
                  nodeEmojis={nodeEmojis}
                  nodeId={basePost?.node.id}
                  postAuthorId={postAuthorId}
                />
              }
            />
          ) : null}
          {post && canReact ? (
            <ReactionActions
              emojis={availablePostEmojis}
              isActive={(emoji) =>
                hasMyReaction(post.my_reactions, post.reactions_summary, emoji)
              }
              getTitle={(emoji) =>
                reactionActionTitle(
                  "post",
                  emoji,
                  hasMyReaction(
                    post.my_reactions,
                    post.reactions_summary,
                    emoji,
                  ),
                  isSelf,
                )
              }
              onSelect={handleReact}
            />
          ) : null}
          {post &&
          canInteract &&
          !isSelf &&
          !isAnonymousAuthor &&
          !existingReward ? (
            <Action.Push
              title={UI.post.reward}
              icon={Icon.Gift}
              target={
                <RewardForm
                  target={{
                    type: "post",
                    id: post.id,
                    label: postTargetLabel,
                  }}
                  path={path || undefined}
                  isSelf={isSelf || isAnonymousAuthor}
                  existingReward={existingReward}
                  onRewarded={handleRewarded}
                />
              }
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
          <Action
            title={UI.common.refresh}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          <Action.Push
            title={UI.common.about}
            icon={Icon.Info}
            target={<AboutView />}
          />
        </ActionPanel>
      }
    />
  );
}
