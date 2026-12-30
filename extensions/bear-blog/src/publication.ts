import type { PostStatus, PostSummary } from "./bear-api";

export function publicationDateError(
  status: PostStatus,
  date: Date | null,
  now = new Date(),
) {
  if (status === "scheduled" && (!date || date <= now))
    return "Choose a future date and time.";
  if (status === "published" && date && date > now)
    return "Choose a past date, or select Scheduled.";
}

export function publicationFields(
  status: PostStatus,
  date: Date | null,
  post?: PostSummary,
  now = new Date(),
) {
  if (status === "draft") return { publish: false };
  // An explicit time distinguishes “publish now” from a schedule set on Bear during editing.
  const publishNow = post && (!post.publish || post.published_date);
  const publishedDate = date ?? (publishNow ? now : undefined);
  return {
    publish: true,
    ...(publishedDate && { published_date: publishedDate.toISOString() }),
  };
}
