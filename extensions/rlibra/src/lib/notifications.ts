import { Icon, Image } from "@raycast/api";

import { type NotificationItem, type NotificationType } from "./api";
import { getCachedAvatar, isAllowedAvatarUrl } from "./avatars";
import { SITE_URL } from "./constants";
import { type EmojiLookup, replaceEmojiShortcodes } from "./emojis";
import { UI } from "./strings";

const TYPE_META: Record<NotificationType, { label: string; icon: Icon }> = {
  reply: { label: UI.notifications.typeReply, icon: Icon.Reply },
  reply_mention: {
    label: UI.notifications.typeReplyMention,
    icon: Icon.AtSymbol,
  },
  mention: { label: UI.notifications.typeMention, icon: Icon.AtSymbol },
  reaction: { label: UI.notifications.typeReaction, icon: Icon.Heart },
  favorite: { label: UI.notifications.typeFavorite, icon: Icon.Star },
  comment_pin: { label: UI.notifications.typeCommentPin, icon: Icon.Pin },
  follow: { label: UI.notifications.typeFollow, icon: Icon.AddPerson },
  badge_unlocked: {
    label: UI.notifications.typeBadgeUnlocked,
    icon: Icon.Medal,
  },
  level_up: { label: UI.notifications.typeLevelUp, icon: Icon.ArrowUpCircle },
  attribute_up: {
    label: UI.notifications.typeAttributeUp,
    icon: Icon.Bolt,
  },
  get_reward: { label: UI.notifications.typeReward, icon: Icon.Gift },
  pandora: { label: UI.notifications.typePandora, icon: Icon.Box },
  content_check: {
    label: UI.notifications.typeContentCheck,
    icon: Icon.Shield,
  },
  system: { label: UI.notifications.typeSystem, icon: Icon.Megaphone },
};

const FALLBACK_TYPE_META = {
  label: UI.notifications.typeOther,
  icon: Icon.Bell,
};

export interface NotificationTarget {
  shortId?: string;
  url?: string;
  username?: string;
}

function stringValue(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function numberValue(value: unknown): number | undefined {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function typeMeta(type: string): { label: string; icon: Icon } {
  return TYPE_META[type as NotificationType] ?? FALLBACK_TYPE_META;
}

function plainText(
  value: unknown,
  emojiLookup: EmojiLookup,
): string | undefined {
  const text = stringValue(value);
  if (!text) return undefined;
  const cleaned = replaceEmojiShortcodes(
    text
      .replace(/!\[[^\]]*\]\([^)]*\)/g, UI.common.image)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[#>*_`~]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    emojiLookup,
  );
  if (!cleaned) return undefined;
  return cleaned.length > 180 ? `${cleaned.slice(0, 179)}…` : cleaned;
}

function notificationSender(item: NotificationItem): string | undefined {
  const payload = item.payload ?? {};
  if (item.type === "follow") {
    return (
      stringValue(payload.followerUsername) ??
      stringValue(payload.follower_username) ??
      stringValue(item.from_user?.username)
    );
  }
  return (
    stringValue(payload.alias_name) ?? stringValue(item.from_user?.username)
  );
}

export function notificationAvatarUrl(
  item: NotificationItem,
): string | undefined {
  return (
    stringValue(item.payload?.alias_avatar_url) ??
    stringValue(item.from_user?.avatar_url) ??
    undefined
  );
}

function reactionsSummary(
  reactions: unknown,
  emojiLookup: EmojiLookup,
): string | undefined {
  if (!reactions || typeof reactions !== "object" || Array.isArray(reactions)) {
    return undefined;
  }
  const entries = Object.entries(reactions as Record<string, unknown>)
    .map(([emoji, count]) => [emoji, numberValue(count)] as const)
    .filter(
      (entry): entry is readonly [string, number] =>
        entry[1] !== undefined && entry[1] > 0,
    )
    .slice(0, 4)
    .map(
      ([emoji, count]) =>
        `${replaceEmojiShortcodes(emoji, emojiLookup)} ${count}`,
    );
  return entries.length > 0 ? entries.join(" · ") : undefined;
}

export function notificationSummary(
  item: NotificationItem,
  emojiLookup: EmojiLookup,
): string | undefined {
  const payload = item.payload ?? {};
  const commentText = plainText(payload.commentText, emojiLookup);
  const postTitle =
    plainText(payload.postTitle, emojiLookup) ??
    plainText(payload.articleTitle, emojiLookup) ??
    plainText(payload.contentTitle, emojiLookup);
  const message =
    plainText(payload.error, emojiLookup) ??
    plainText(payload.message, emojiLookup);
  const event = [
    stringValue(payload.event_name),
    stringValue(payload.event_title),
  ]
    .filter(Boolean)
    .join(": ");
  const rewardAmount = numberValue(payload.amount);
  const coins = numberValue(payload.coins);

  switch (item.type) {
    case "reply":
    case "reply_mention":
    case "mention":
      return [commentText, postTitle].filter(Boolean).join(" · ") || postTitle;
    case "comment_pin":
      return (
        [
          commentText,
          postTitle,
          coins !== undefined && coins !== 0
            ? UI.notifications.coinsSigned(coins)
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ") || postTitle
      );
    case "reaction":
      return [
        reactionsSummary(payload.reactions, emojiLookup),
        payload.reactionType === "comment"
          ? (commentText ?? postTitle)
          : (postTitle ?? commentText),
      ]
        .filter(Boolean)
        .join(" · ");
    case "favorite":
      return postTitle;
    case "follow":
      return UI.notifications.followedYou;
    case "get_reward": {
      const rewardTarget = /comment/i.test(payload.rewardType ?? "")
        ? (commentText ?? postTitle)
        : (postTitle ?? commentText);
      return [
        rewardAmount !== undefined
          ? UI.notifications.coinsSigned(rewardAmount)
          : undefined,
        rewardTarget,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    case "badge_unlocked":
      return plainText(payload.badge_name, emojiLookup);
    case "level_up":
    case "attribute_up":
      return message;
    case "content_check":
      return [
        payload.contentType === "comment"
          ? (commentText ?? postTitle)
          : (postTitle ?? commentText),
        message,
      ]
        .filter(Boolean)
        .join(" · ");
    case "system":
      return [message, postTitle].filter(Boolean).join(" · ");
    case "pandora":
      return message ?? (event || undefined);
    default:
      return message ?? commentText ?? postTitle;
  }
}

export function notificationTitle(item: NotificationItem): string {
  const meta = typeMeta(item.type);
  const sender = notificationSender(item);
  if (
    item.type === "system" ||
    item.type === "badge_unlocked" ||
    item.type === "level_up" ||
    item.type === "attribute_up" ||
    item.type === "pandora" ||
    item.type === "content_check"
  ) {
    return meta.label;
  }
  return sender ? `${sender} · ${meta.label}` : meta.label;
}

function absoluteUrl(value: string): string {
  return /^https?:\/\//i.test(value)
    ? value
    : `${SITE_URL}${value.startsWith("/") ? value : `/${value}`}`;
}

export function isSiteUrl(value: string): boolean {
  try {
    return new URL(value, SITE_URL).origin === SITE_URL;
  } catch {
    return false;
  }
}

function parseShortId(path: string): string | undefined {
  try {
    const url = new URL(path, SITE_URL);
    if (url.origin !== SITE_URL) return undefined;
    return url.pathname.match(/^\/post\/[^/]+\/([^/?#]+)/)?.[1];
  } catch {
    return undefined;
  }
}

export function notificationTarget(item: NotificationItem): NotificationTarget {
  const payload = item.payload ?? {};
  const explicitPath =
    stringValue(payload.path) ??
    stringValue(item.path) ??
    stringValue(payload.articleLink);
  let postShortId =
    stringValue(payload.postShortId) ?? stringValue(payload.post_short_id);
  const postSlug = stringValue(payload.postSlug);
  if (
    !postShortId &&
    postSlug &&
    (item.type === "favorite" || item.type === "system") &&
    /竞猜/.test(stringValue(payload.postTitle) ?? "")
  ) {
    postShortId = postSlug;
  }
  const nodeSlug =
    stringValue(payload.postNodeSlug) ?? stringValue(payload.node_slug);
  const commentId =
    stringValue(payload.commentId) ??
    stringValue(payload.comment_id) ??
    stringValue(item.related_id) ??
    stringValue(payload.related_id);
  const followerUsername =
    item.type === "follow"
      ? (stringValue(payload.followerUsername) ??
        stringValue(payload.follower_username) ??
        stringValue(item.from_user?.username))
      : undefined;

  let url = explicitPath ? absoluteUrl(explicitPath) : undefined;
  if (url && commentId && isSiteUrl(url) && !/[?&]commentId=/.test(url)) {
    url = `${url}${url.includes("?") ? "&" : "?"}commentId=${encodeURIComponent(commentId)}`;
  }
  if (!url && postShortId) {
    const path = `/post/${encodeURIComponent(nodeSlug || "_")}/${encodeURIComponent(postShortId)}`;
    url = `${SITE_URL}${path}${commentId ? `?commentId=${encodeURIComponent(commentId)}` : ""}`;
  }
  if (!url && item.type === "system" && payload.rssFeedId) {
    url = `${SITE_URL}/blog/my`;
  }
  if (!url && followerUsername) {
    url = `${SITE_URL}/user/${encodeURIComponent(followerUsername)}/about`;
  }
  if (!url) {
    const feedUrl = stringValue(payload.feedUrl);
    if (feedUrl && /^https?:\/\//i.test(feedUrl)) url = feedUrl;
  }

  const shortId = postShortId ?? (url ? parseShortId(url) : undefined);
  return { shortId, url, username: followerUsername };
}

export function notificationIcon(
  item: NotificationItem,
  avatarSources: Record<string, string>,
): Image.ImageLike {
  const avatarUrl = notificationAvatarUrl(item);
  if (avatarUrl && isAllowedAvatarUrl(avatarUrl)) {
    const source = avatarSources[avatarUrl] ?? getCachedAvatar(avatarUrl);
    if (source) return { source, mask: Image.Mask.Circle };
  }
  return typeMeta(item.type).icon;
}

export function notificationKeywords(
  item: NotificationItem,
  emojiLookup: EmojiLookup,
): string[] {
  const sender = notificationSender(item);
  const summary = notificationSummary(item, emojiLookup);
  const meta = typeMeta(item.type);
  return [sender, summary, meta.label, item.type].filter(
    (value): value is string => Boolean(value),
  );
}
