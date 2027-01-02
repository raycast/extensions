import { listPosts, listUpcomingPosts } from "../lib/api";
import { summarizePost } from "../lib/tools";

type Input = {
  /** Which posts to list. "scheduled" gives the next one to go out first; the others give the latest first. */
  status: "scheduled" | "draft" | "published" | "failed";
  /** How many posts to return, from 1 to 50. Defaults to 20. */
  limit?: number;
  /** nextCursor from the previous call, for the next page. Not for "scheduled". */
  cursor?: string;
};

export default async function tool({ status, limit = 20, cursor }: Input) {
  const count = Math.min(Math.max(Math.trunc(limit), 1), 50);
  if (status === "scheduled") {
    const posts = await listUpcomingPosts();
    return { total: posts.length, posts: posts.slice(0, count).map(summarizePost) };
  }
  const page = await listPosts(status, cursor, count);
  return { posts: page.posts.map(summarizePost), nextCursor: page.nextCursor };
}
