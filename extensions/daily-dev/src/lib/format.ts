import { Post } from "./api";

export function relativeDate(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return undefined;
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Shared and freeform posts have no external URL; fall back to the daily.dev discussion page. */
export function postLink(post: Post): string {
  return post.url || post.commentsPermalink;
}

/** Shared posts can come back without a title. */
export function postTitle(post: Post): string {
  if (post.title?.trim()) return post.title.trim();
  if (post.summary?.trim()) return post.summary.trim().slice(0, 120);
  return post.author?.name ? `Post by ${post.author.name}` : "Untitled post";
}

export function postMarkdown(post: Post): string {
  const lines = [`# ${postTitle(post)}`];
  if (post.image) lines.push(`![](${post.image})`);
  if (post.summary) lines.push(post.summary);
  if (post.tags?.length) lines.push(post.tags.map((tag) => `\`#${tag}\``).join(" "));
  return lines.join("\n\n");
}
