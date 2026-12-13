import { List } from "@raycast/api";
import { useState } from "react";
import { PostList } from "./components/PostList";
import { usePosts } from "./lib/usePosts";

const TAGS = ["", "ai", "javascript", "python", "react", "devops", "rust", "golang", "security", "webdev"];

export default function Command() {
  const [tag, setTag] = useState("");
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
        <List.Dropdown tooltip="Tag" storeValue onChange={setTag}>
          {TAGS.map((value) => (
            <List.Dropdown.Item key={value || "all"} title={value ? `#${value}` : "All tags"} value={value} />
          ))}
        </List.Dropdown>
      }
    />
  );
}
