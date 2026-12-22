import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { PostList } from "./components/PostList";
import { usePosts } from "./lib/usePosts";
import { withDailyDevAuth } from "./lib/auth";

const TAGS = ["", "ai", "javascript", "python", "react", "devops", "rust", "golang", "security", "webdev"];

function Command() {
  // Read the saved tag before the first request, so opening the command costs one API call, not two.
  const [tag, setTag] = useCachedState("popular-tag", "");
  const { data, isLoading, pagination, error, revalidate } = usePosts("/feeds/popular", { tags: tag || undefined });
  return (
    <PostList
      posts={data}
      isLoading={isLoading}
      pagination={pagination}
      error={error}
      onRetry={revalidate}
      searchBarPlaceholder="Filter popular posts"
      emptyTitle="No popular posts right now"
      searchBarAccessory={
        <List.Dropdown tooltip="Tag" value={tag} onChange={setTag}>
          {TAGS.map((value) => (
            <List.Dropdown.Item key={value || "all"} title={value ? `#${value}` : "All tags"} value={value} />
          ))}
        </List.Dropdown>
      }
    />
  );
}

export default withDailyDevAuth(Command);
