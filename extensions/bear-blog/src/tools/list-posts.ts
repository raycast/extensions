import { statusOf } from "../bear-api";
import { bear } from "../connection";

type Input = {
  /** Choose which posts or pages to list. Defaults to all. */
  filter?: "all" | "posts" | "pages" | "draft" | "published" | "scheduled";
  /** Start at 1. Pass nextPage from the previous result to continue. */
  page?: number;
};
export default async function listPosts({ filter = "all", page = 1 }: Input) {
  const result = await bear().posts(page, filter);
  return {
    total: result.count,
    nextPage: result.next_page,
    posts: result.posts.map((post) => ({
      uid: post.uid,
      title: post.title,
      status: statusOf(post),
      type: post.is_page ? "page" : "post",
      tags: post.tags,
      updated: post.last_modified,
      publishDate: post.published_date,
      url: post.publish ? post.url : undefined,
    })),
  };
}
