import type { Tool } from "@raycast/api";
import { getPost, updatePost } from "../lib/api";
import { describeCard, getSavedReplies, listMedia, toCard, toReplies, toSettings } from "../lib/confirmation";
import { toIsoTime } from "../lib/dates";
import { describeMedia, uploadFiles } from "../lib/media";
import { toCaptionsById } from "../lib/tools";
import type { Replies } from "../lib/types";

type Input = {
  /** The id of the post to change, from list-posts. */
  postId: string;
  /** The new text. An account with a text of its own keeps it, unless platformCaptions changes it too. */
  caption?: string;
  /** The new time, as ISO 8601 with a time zone. It must be ahead. */
  scheduledFor?: string;
  /** Drafts only: schedule the draft, at scheduledFor or the time it was saved with. Only when the user asked for it. */
  schedule?: boolean;
  /** Publish the post right away. Only when the user asked for it. */
  postNow?: boolean;
  /** Every account the post should go to after the change, from list-accounts: include the ones to keep. */
  accountIds?: string[];
  /** Full paths of new photos, or of one video, on this computer. They replace the post's media, unless mediaUrls lists the ones to keep. */
  files?: string[];
  /** Links of the photos, or the video, the post should have after the change. To keep one, include its link from get-post. An empty list removes them all. */
  mediaUrls?: string[];
  /** New texts for some of the accounts. An empty text goes back to the shared one. */
  platformCaptions?: { accountId: string; caption: string }[];
  /** The new first comment, on X, LinkedIn and Bluesky. An empty text removes it. */
  firstComment?: string;
  /** The new posts of the thread on X and Bluesky. Replaces everything under the post. */
  thread?: string[];
  /** TikTok only, needed when adding a TikTok account: who can see it. Ask the user, never choose for them. */
  tiktokPrivacy?: "PUBLIC_TO_EVERYONE" | "FOLLOWER_OF_CREATOR" | "MUTUAL_FOLLOW_FRIENDS" | "SELF_ONLY";
  /** Pinterest only, needed when adding a Pinterest account: a board's id from list-accounts. */
  pinterestBoardId?: string;
};

function getQuestion(input: Input, isDraft: boolean): string {
  if (input.postNow) {
    return "Publish this post now?";
  }
  if (isDraft) {
    return input.schedule ? "Schedule this draft?" : "Change this draft?";
  }
  return "Change this scheduled post?";
}

/** The photos or video the post has after the change, and the ones it loses. */
function getMediaChange({ files, mediaUrls }: Input, current: string[]) {
  if (!mediaUrls && !files?.length) {
    return undefined;
  }
  const after = [...(mediaUrls ?? []), ...(files ?? [])];
  const removed = current.filter((url) => !after.includes(url));
  const isReplaced = removed.length === current.length && after.length > 0;
  const lost = describeMedia(removed);
  return {
    after,
    removed,
    warning:
      removed.length === 0
        ? ""
        : isReplaced
          ? ` The new media replaces what it has now (${lost}).`
          : ` This removes ${lost} from it.`,
  };
}

/** As the API does it: a new thread replaces everything, a new first comment keeps what follows it. */
function getReplies({ firstComment, thread }: Input, saved: Replies): string[] | undefined {
  if (firstComment === undefined && thread === undefined) {
    return toReplies(saved);
  }
  return toReplies({ firstComment, thread: thread ?? saved.thread }) ?? [];
}

/** Every change asks first, a draft's too: it can't be undone. The card is the post after the change. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const post = await getPost(input.postId);
  const saved = toCard(post);
  const media = getMediaChange(input, saved.media);
  const accountIds = input.accountIds ?? saved.accountIds;
  const choices = toSettings(input);
  const info = await describeCard({
    accountIds,
    caption: input.caption ?? saved.caption,
    when: input.postNow ? undefined : input.scheduledFor ? toIsoTime(input.scheduledFor) : saved.when,
    media: media?.after ?? saved.media,
    captions: { ...saved.captions, ...toCaptionsById(input.platformCaptions) },
    settings: Object.fromEntries(accountIds.map((id) => [id, { ...saved.settings[id], ...choices }])),
    replies: getReplies(input, getSavedReplies(post)),
  });
  return {
    message: `${getQuestion(input, post.status === "draft")}${media?.warning ?? ""}`,
    info: media?.removed.length ? [...info, { name: "Removed Media", value: listMedia(media.removed) }] : info,
  };
};

export default async function tool({ postId, scheduledFor, files, mediaUrls, platformCaptions, ...changes }: Input) {
  const uploaded = await uploadFiles(files ?? []);
  return updatePost(postId, {
    ...changes,
    platformCaptions: toCaptionsById(platformCaptions),
    ...(scheduledFor ? { scheduledFor: toIsoTime(scheduledFor) } : {}),
    ...(uploaded.length > 0 || mediaUrls ? { mediaUrls: [...(mediaUrls ?? []), ...uploaded] } : {}),
  });
}
