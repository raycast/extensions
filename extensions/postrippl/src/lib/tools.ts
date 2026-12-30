import type { Tool } from "@raycast/api";
import { listAccounts } from "./api";
import { getPlatformName } from "./platforms";
import type { Post } from "./types";

type Info = NonNullable<NonNullable<Awaited<ReturnType<Tool.Confirmation<unknown>>>>["info"]>;

/** "Instagram (studiohana), X (hana)" for a confirmation. */
export async function describeAccounts(accountIds: string[]): Promise<string> {
  const accounts = await listAccounts();
  return accountIds
    .map((id) => {
      const account = accounts.find((candidate) => candidate.id === id);
      return account ? `${getPlatformName(account.platform)} (${account.username})` : `Unknown account ${id}`;
    })
    .join(", ");
}

/** The rows of a confirmation, without the empty ones. */
export function toInfo(rows: Record<string, string | undefined>): Info {
  return Object.entries(rows).flatMap(([name, value]) => (value ? [{ name, value }] : []));
}

/** When a post goes out: a draft may have no time. */
export function getTime(post: Post): string | null {
  if (post.status !== "draft") {
    return post.scheduledFor;
  }
  return post.draft ? post.draft.scheduledFor : post.hasDate ? post.scheduledFor : null;
}

/** Where a draft is set to go. A draft read by itself only has the accounts' ids. */
function getDraftAccounts(post: Post) {
  return (
    post.draftAccounts?.map(({ id, platform, platformUsername }) => ({
      accountId: id,
      platform,
      username: platformUsername,
    })) ??
    post.draft?.snsAccountIds.map((accountId) => ({ accountId })) ??
    []
  );
}

/** A post without the parts an AI model has no use for. */
export function summarizePost(post: Post) {
  return {
    id: post.id,
    isDraft: post.status === "draft",
    caption: post.caption,
    scheduledFor: getTime(post),
    mediaUrls: post.mediaUrls ?? [],
    accounts:
      post.status === "draft"
        ? getDraftAccounts(post)
        : post.platforms.map((entry) => ({
            accountId: entry.snsAccountId,
            platform: entry.platform,
            username: entry.platformUsername,
            status: entry.status,
            ...(entry.caption === post.caption ? {} : { caption: entry.caption }),
            ...(entry.failureReason ? { failureReason: entry.failureReason } : {}),
            ...(entry.platformMetadata?.publishedUrl ? { url: entry.platformMetadata.publishedUrl } : {}),
          })),
  };
}

/** Raycast's AI fills a list of pairs more reliably than an object with ids for keys. */
export function toCaptionsById(
  captions: { accountId: string; caption: string }[] | undefined,
): Record<string, string> | undefined {
  return captions?.length
    ? Object.fromEntries(captions.map(({ accountId, caption }) => [accountId, caption]))
    : undefined;
}
