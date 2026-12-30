import type { Tool } from "@raycast/api";
import { getPost, updatePost } from "../lib/api";
import { formatWhen, toIsoTime } from "../lib/dates";
import { uploadFiles } from "../lib/media";
import { describeAccounts, getTime, toCaptionsById, toInfo } from "../lib/tools";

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
    return input.schedule ? "Schedule this draft?" : "Add these files to the draft?";
  }
  return "Change this scheduled post?";
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const post = await getPost(input.postId);
  const isDraft = post.status === "draft";
  const goesOut = input.schedule || input.postNow;
  // A draft stays private, but a file leaves this computer.
  if (isDraft && !goesOut && !input.files?.length) {
    return undefined;
  }
  const time = input.scheduledFor ? toIsoTime(input.scheduledFor) : getTime(post);
  const accountIds =
    input.accountIds ?? (isDraft ? post.draft?.snsAccountIds : post.platforms.map(({ snsAccountId }) => snsAccountId));
  const media = [...(input.mediaUrls ?? []), ...(input.files ?? [])];
  return {
    message: getQuestion(input, isDraft),
    info: toInfo({
      Text: input.caption ?? post.caption ?? undefined,
      When: time && !input.postNow ? formatWhen(new Date(time)) : undefined,
      Accounts: accountIds?.length ? await describeAccounts(accountIds) : undefined,
      "Other Texts": input.platformCaptions?.map(({ caption }) => caption).join("\n\n"),
      "First Comment": input.firstComment,
      Thread: input.thread?.join("\n\n"),
      Media: input.mediaUrls && media.length === 0 ? "None" : media.join("\n"),
    }),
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
