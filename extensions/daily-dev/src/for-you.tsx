import { PostList } from "./components/PostList";
import { usePosts } from "./lib/usePosts";

export default function Command() {
  const { data, isLoading, pagination } = usePosts("/feeds/foryou");
  return (
    <PostList
      posts={data}
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter your For You feed"
      emptyTitle="Your feed is empty"
      emptyDescription="Follow a few tags on daily.dev to personalize it."
    />
  );
}
