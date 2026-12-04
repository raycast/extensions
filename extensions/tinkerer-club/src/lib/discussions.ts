import { reportedCommentCount, type FeedPost } from "./feed";

export function discussionRows(posts: FeedPost[]) {
  const seen = new Set<string>();
  return posts.flatMap((post) => {
    if (post.type !== "SHORT" || seen.has(post.id)) return [];
    seen.add(post.id);
    const text = (post.title?.trim() || post.content)
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const title = text.length > 90 ? text.slice(0, 89).trimEnd() + "…" : text;
    return [
      {
        id: post.id,
        title: title || "Discussion",
        author: post.author.name,
        replies: reportedCommentCount(post.raw),
        url: post.url,
      },
    ];
  });
}
