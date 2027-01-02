import type { AntigravityUsage } from "./types.ts";

type QuotaBucket = NonNullable<AntigravityUsage["quotaGroups"]>[number]["buckets"][number];

/** Antigravity's own bucket ids, named and ordered the way OpenUsage shows them. */
const BUCKET_TITLES: Record<string, string> = {
  "gemini-5h": "Gemini 5h",
  "gemini-weekly": "Gemini Weekly",
  "gemini-argon-wtu-weekly": "Argon Weekly",
  "3p-5h": "Other 5h",
  "3p-weekly": "Other Weekly",
};
const BUCKET_ORDER = Object.keys(BUCKET_TITLES);

/** One flat row per quota bucket: "Gemini 5h", "Other Weekly"… Unknown buckets follow, named by group. */
export function getQuotaRows(
  groups: NonNullable<AntigravityUsage["quotaGroups"]>,
): { title: string; bucket: QuotaBucket }[] {
  const rows = groups.flatMap((group) =>
    group.buckets.map((bucket) => ({
      title: BUCKET_TITLES[bucket.bucketId] ?? `${group.displayName} ${bucket.displayName}`,
      bucket,
    })),
  );
  const rank = (bucketId: string) => {
    const index = BUCKET_ORDER.indexOf(bucketId);
    return index === -1 ? BUCKET_ORDER.length : index;
  };
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => rank(a.row.bucket.bucketId) - rank(b.row.bucket.bucketId) || a.index - b.index)
    .map(({ row }) => row);
}
