import { PostList } from "./components/PostList";
import { usePosts } from "./lib/usePosts";

export default function Command() {
  const { data, isLoading, pagination, error, revalidate } = usePosts("/bookmarks/", {}, true, true);
  return (
    <PostList
      posts={data}
      isLoading={isLoading}
      pagination={pagination}
      error={error}
      onRetry={revalidate}
      bookmarks
      onChanged={revalidate}
      searchBarPlaceholder="Filter your bookmarks"
      emptyTitle="No bookmarks yet"
      emptyDescription="Use the Bookmark action on any post to save it here."
    />
  );
}
