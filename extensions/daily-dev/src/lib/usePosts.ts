import { useFetch } from "@raycast/utils";
import { authHeaders, parseResponse, Post, PostsPage, postsUrl } from "./api";

const PAGE_SIZE = 20;

/** Shared posts without a title or summary carry no information in a list, so feeds skip them. */
function hasContent(post: Post) {
  return Boolean(post.title?.trim() || post.summary?.trim());
}

export function usePosts(
  path: string,
  params: Record<string, string | undefined> = {},
  execute = true,
  keepEmpty = false,
) {
  return useFetch(
    (options: { page: number; cursor?: string | null }) =>
      postsUrl(path, { ...params, limit: PAGE_SIZE }, options.cursor),
    {
      headers: authHeaders(),
      execute,
      keepPreviousData: true,
      parseResponse: parseResponse<PostsPage>,
      mapResult(result: PostsPage) {
        return {
          data: keepEmpty ? result.data : result.data.filter(hasContent),
          hasMore: result.pagination?.hasNextPage ?? false,
          cursor: result.pagination?.cursor ?? undefined,
        };
      },
      initialData: [] as Post[],
    },
  );
}
