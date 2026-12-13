import { reportedAuthorName, reportedCommentCount, type FeedPost } from "./feed";

export function discussionRows(posts: FeedPost[]) {
  const seen = new Set<string>();
  return posts.flatMap((post) => {
    if (post.type !== "SHORT" || seen.has(post.id)) return [];
    seen.add(post.id);
    const heading =
      post.title?.trim() ||
      post.content
        .replace(/<br\b[^>]*>|<\/(?:p|div|h[1-6]|li)>/gi, "\n")
        .replace(/<[^>]*>/g, " ")
        .split(/\r?\n/)
        .find((line) => line.trim());
    const title = heading
      ?.replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return [
      {
        id: post.id,
        title: title || "Discussion",
        author: reportedAuthorName(post.raw),
        replies: reportedCommentCount(post.raw),
        url: post.url,
      },
    ];
  });
}
