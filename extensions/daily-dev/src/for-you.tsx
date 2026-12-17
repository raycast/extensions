import { PostList } from "./components/PostList";
import { usePosts } from "./lib/usePosts";
import { withDailyDevAuth } from "./lib/auth";

function Command() {
  const { data, isLoading, pagination, error, revalidate } = usePosts("/feeds/foryou");
  return (
    <PostList
      posts={data}
      isLoading={isLoading}
      pagination={pagination}
      error={error}
      onRetry={revalidate}
      searchBarPlaceholder="Filter your For You feed"
      emptyTitle="Your feed is empty"
      emptyDescription="Follow a few tags on daily.dev to personalize it."
    />
  );
}

export default withDailyDevAuth(Command);
