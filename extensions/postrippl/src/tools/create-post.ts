import type { Tool } from "@raycast/api";
import { createPost } from "../lib/api";
import { formatWhen, toIsoTime } from "../lib/dates";
import { uploadFiles } from "../lib/media";
import { describeAccounts, toCaptionsById, toInfo } from "../lib/tools";

type Input = {
  /** Ids of the accounts to post to, from list-accounts. May be empty only for a draft. */
  accountIds: string[];
  /** The exact text of the post. On YouTube its first line becomes the video's title. */
  caption: string;
  /** "schedule" needs scheduledFor. Use "now" only when the user asked to publish right away. */
  when: "schedule" | "now" | "draft";
  /** When to publish, as ISO 8601 with a time zone. It must be ahead. */
  scheduledFor?: string;
  /** Full paths of photos, or of one video, on this computer. Only files the user gave or named. */
  files?: string[];
  /** Public links to photos or one video. With files too, the files come first. */
  mediaUrls?: string[];
  /** A different text for some of the accounts. */
  platformCaptions?: { accountId: string; caption: string }[];
  /** A comment added under the post once it is live, on X, LinkedIn and Bluesky. */
  firstComment?: string;
  /** The posts that follow this one as a thread, on X and Bluesky. Leave out the first one: it is the caption. */
  thread?: string[];
  /** TikTok only, required to schedule or publish there: who can see it. Ask the user, never choose for them. */
  tiktokPrivacy?: "PUBLIC_TO_EVERYONE" | "FOLLOWER_OF_CREATOR" | "MUTUAL_FOLLOW_FRIENDS" | "SELF_ONLY";
  /** TikTok only: let people comment. Off unless the user says yes. */
  tiktokComments?: boolean;
  /** Pinterest only, required there: the id of one of the account's boards, from list-accounts. */
  pinterestBoardId?: string;
  /** Pinterest only: the pin's title, up to 100 characters. */
  pinterestTitle?: string;
  /** Pinterest only: the page the pin opens, as a full https link. */
  pinterestLink?: string;
  /** YouTube only: who can watch. Public unless the user says otherwise. */
  youtubeVisibility?: "public" | "unlisted" | "private";
  /** Instagram only: post to the Story instead of the feed. One photo, or a video of up to 60 seconds. */
  instagramStory?: boolean;
  /** Adds each platform's AI label. Set it when the photo or video was made with AI. */
  madeWithAi?: boolean;
  /** YouTube only: adds the paid promotion label, when a brand paid for the video. */
  paidPromotion?: boolean;
};

const QUESTIONS = {
  schedule: "Schedule this post?",
  now: "Publish this post now?",
  draft: "Save this draft with these files?",
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  // A draft stays private, but a file leaves this computer.
  if (input.when === "draft" && !input.files?.length) {
    return undefined;
  }
  const media = [...(input.files ?? []), ...(input.mediaUrls ?? [])];
  return {
    message: QUESTIONS[input.when],
    info: toInfo({
      Accounts: await describeAccounts(input.accountIds),
      When:
        input.scheduledFor && input.when === "schedule"
          ? formatWhen(new Date(toIsoTime(input.scheduledFor)))
          : undefined,
      Text: input.caption,
      "Other Texts": input.platformCaptions?.map(({ caption }) => caption).join("\n\n"),
      "First Comment": input.firstComment,
      Thread: input.thread?.join("\n\n"),
      Media: media.join("\n"),
    }),
  };
};

export default async function tool({ when, scheduledFor, files, mediaUrls, platformCaptions, ...post }: Input) {
  if (when === "schedule" && !scheduledFor) {
    throw new Error("Set scheduledFor to the time the post goes out. Ask the user if they didn't give one.");
  }
  const media = [...(await uploadFiles(files ?? [])), ...(mediaUrls ?? [])];
  return createPost({
    ...post,
    platformCaptions: toCaptionsById(platformCaptions),
    mediaUrls: media.length > 0 ? media : undefined,
    ...(when === "now" ? { postNow: true } : {}),
    ...(when === "draft" ? { isDraft: true } : {}),
    ...(when === "schedule" && scheduledFor ? { scheduledFor: toIsoTime(scheduledFor) } : {}),
  });
}
