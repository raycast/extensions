import type { AntigravityQuotaBucket, AntigravityQuotaGroup } from "./types.ts";

/**
 * Words that mark a group as third-party (Claude, GPT and the like). Those pools are allocated and
 * exhausted separately from Gemini, which is what the subscription is built around.
 */
const THIRD_PARTY_WORDS = ["claude", "gpt", "openai", "anthropic"];

/** The CLI and quota API name third-party pools `3p-5h`, `3p-weekly`, whatever their group is called. */
const THIRD_PARTY_BUCKET_PREFIX = "3p-";

function groupIsThirdParty(group: AntigravityQuotaGroup): boolean {
  const text = [group.displayName, group.description ?? ""].join(" ").toLowerCase();
  return THIRD_PARTY_WORDS.some((word) => text.includes(word));
}

function bucketIsThirdParty(bucket: AntigravityQuotaBucket): boolean {
  return bucket.bucketId.toLowerCase().startsWith(THIRD_PARTY_BUCKET_PREFIX);
}

function firstPartyBuckets(groups: readonly AntigravityQuotaGroup[]): AntigravityQuotaBucket[] {
  return groups
    .filter((group) => !groupIsThirdParty(group))
    .flatMap((group) => group.buckets)
    .filter((bucket) => !bucketIsThirdParty(bucket));
}

/**
 * The single "remaining" percentage behind the list badge: the tightest first-party bucket. Third-party
 * groups and `3p-` buckets are left out, so an exhausted Claude/GPT pool doesn't turn a healthy Gemini
 * account red. When nothing first-party is reported, the tightest bucket of all is used instead, and
 * 100 when there are no buckets, so the badge is never blank.
 */
export function effectiveAntigravityPercent(groups: readonly AntigravityQuotaGroup[]): number {
  const preferred = firstPartyBuckets(groups);
  const candidates = preferred.length > 0 ? preferred : groups.flatMap((group) => group.buckets);
  return candidates.reduce((lowest, bucket) => Math.min(lowest, bucket.percentLeft), 100);
}
