import type { Tool } from "@raycast/api";
import { listAccounts } from "./api";
import { formatWhen } from "./dates";
import { describeMedia } from "./media";
import { getPlatformName, TIKTOK_PRIVACY, YOUTUBE_VISIBILITY } from "./platforms";
import { getTime } from "./tools";
import type { Account, AccountSettings, Post, PostOptions, Replies } from "./types";

type Info = NonNullable<NonNullable<Awaited<ReturnType<Tool.Confirmation<unknown>>>>["info"]>;

/** A post as someone has to see it before they say yes to it. */
export interface PostCard {
  accountIds: string[];
  caption: string;
  when?: string | null;
  media: string[];
  /** The accounts with a text of their own, by id. */
  captions: Record<string, string>;
  /** By account id. */
  settings: Record<string, AccountSettings>;
  /** The first comment, then the rest of the thread. An empty list says that there is none. */
  replies?: string[];
}

/** What goes under a post, in order, or undefined when nothing does. */
export function toReplies({ firstComment, thread }: Replies): string[] | undefined {
  const replies = [firstComment ?? "", ...(thread ?? [])].filter((text) => text.trim());
  return replies.length > 0 ? replies : undefined;
}

/** What is saved under a post. A draft can have a thread without a first comment. */
export function getSavedReplies(post: Post): Replies {
  if (post.status === "draft") {
    return { firstComment: post.draft?.firstComment, thread: post.draft?.thread };
  }
  // X and Bluesky hold the whole thread, LinkedIn only its first comment.
  const saved = post.platforms.map(({ platformMetadata }) => platformMetadata);
  return {
    firstComment: saved.find((row) => row?.firstComment)?.firstComment,
    thread: saved.find((row) => row?.thread)?.thread,
  };
}

/** The post as it is saved today. */
export function toCard(post: Post): PostCard {
  const shared = { caption: post.caption ?? "", when: getTime(post), media: post.mediaUrls ?? [] };
  if (post.status === "draft") {
    return {
      ...shared,
      accountIds: post.draft?.snsAccountIds ?? [],
      captions: post.draft?.platformCaptions ?? {},
      settings: post.draft?.platformSettings ?? {},
      replies: toReplies(getSavedReplies(post)),
    };
  }
  return {
    ...shared,
    accountIds: post.platforms.map(({ snsAccountId }) => snsAccountId),
    captions: Object.fromEntries(
      post.platforms.flatMap(({ snsAccountId, caption }) =>
        caption && caption !== shared.caption ? [[snsAccountId, caption]] : [],
      ),
    ),
    settings: Object.fromEntries(
      post.platforms.map(({ snsAccountId, platformMetadata }) => [snsAccountId, platformMetadata ?? {}]),
    ),
    replies: toReplies(getSavedReplies(post)),
  };
}

/** The choices a tool sends, as the API keeps them. Only the ones that were made. */
export function toSettings(options: Omit<PostOptions, "platformCaptions">): AccountSettings {
  const settings: AccountSettings = {
    tiktokPostMode: options.tiktokPrivacy && "direct",
    privacyLevel: options.tiktokPrivacy,
    disableComment: options.tiktokComments === undefined ? undefined : !options.tiktokComments,
    visibility: options.youtubeVisibility,
    instagramVideoType: options.instagramStory === undefined ? undefined : options.instagramStory ? "story" : "reel",
    boardId: options.pinterestBoardId,
    pinTitle: options.pinterestTitle,
    destinationUrl: options.pinterestLink,
    madeWithAi: options.madeWithAi,
    paidPromotion: options.paidPromotion,
  };
  return Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
}

/** The files of a post: how many, then each one. */
export function listMedia(media: string[]): string {
  return media.length > 0 ? [describeMedia(media), ...media].join("\n") : "None";
}

/** What was chosen for one account. Who can see it is said even when nobody chose. */
function describeSettings({ platform, boards }: Account, settings: AccountSettings): string | undefined {
  if (platform === "tiktok") {
    if (settings.tiktokPostMode === "draft") {
      return "Goes to your drafts in the TikTok app";
    }
    const who = TIKTOK_PRIVACY.find(({ value }) => value === settings.privacyLevel)?.title ?? "Not chosen yet";
    return `Who can see it: ${who}\nComments: ${settings.disableComment === false ? "On" : "Off"}`;
  }
  if (platform === "youtube") {
    return `Who can watch it: ${YOUTUBE_VISIBILITY[settings.visibility ?? "public"]}`;
  }
  if (platform === "instagram") {
    return settings.instagramVideoType === "story" ? "Goes to your Story" : undefined;
  }
  if (platform === "pinterest") {
    const board = boards?.find(({ id }) => id === settings.boardId)?.name ?? settings.boardId ?? "Not chosen yet";
    return [
      `Board: ${board}`,
      settings.pinTitle && `Title: ${settings.pinTitle}`,
      settings.destinationUrl && `Link: ${settings.destinationUrl}`,
    ]
      .filter(Boolean)
      .join("\n");
  }
  return undefined;
}

/** The rows of a confirmation: everything that goes out, and who can see it. */
export async function describeCard(card: PostCard): Promise<Info> {
  const connected = await listAccounts();
  const accounts = card.accountIds.map((id) => ({ id, account: connected.find((candidate) => candidate.id === id) }));
  const nameOf = (id: string) => {
    const account = connected.find((candidate) => candidate.id === id);
    return account ? `${getPlatformName(account.platform)} (${account.username})` : `Unknown account ${id}`;
  };
  const chosen = card.accountIds.map((id) => card.settings[id] ?? {});
  const labels = [
    chosen.some(({ madeWithAi }) => madeWithAi) && "Made with AI",
    chosen.some(({ paidPromotion }) => paidPromotion) && "Paid promotion",
  ].filter(Boolean);

  const rows: [string, string | undefined][] = [
    ["Accounts", card.accountIds.map(nameOf).join(", ") || "None"],
    ...accounts.map(({ id, account }): [string, string | undefined] => [
      nameOf(id),
      account && describeSettings(account, card.settings[id] ?? {}),
    ]),
    ["When", card.when ? formatWhen(new Date(card.when)) : undefined],
    ["Text", card.caption || "None"],
    ...card.accountIds.map((id): [string, string | undefined] => [`Text on ${nameOf(id)}`, card.captions[id]]),
    ["Under the Post", card.replies && (card.replies.join("\n\n") || "None")],
    ["Media", listMedia(card.media)],
    ["Labels", labels.join(", ")],
  ];
  return rows.flatMap(([name, value]) => (value ? [{ name, value }] : []));
}
