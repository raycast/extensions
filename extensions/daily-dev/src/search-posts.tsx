import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useState } from "react";
import { PostList } from "./components/PostList";
import { usePosts } from "./lib/usePosts";
import { withDailyDevAuth } from "./lib/auth";

const TIME_RANGES = [
  { title: "Any time", value: "" },
  { title: "Past day", value: "day" },
  { title: "Past week", value: "week" },
  { title: "Past month", value: "month" },
  { title: "Past year", value: "year" },
];

function Command() {
  const [query, setQuery] = useState("");
  const [time, setTime] = useCachedState("search-time", "");
  const trimmed = query.trim();
  const { data, isLoading, pagination, error, revalidate } = usePosts(
    "/search/posts",
    { q: trimmed, time: time || undefined },
    trimmed.length > 1,
  );

  return (
    <PostList
      posts={trimmed.length > 1 ? data : []}
      isLoading={trimmed.length > 1 && isLoading}
      pagination={trimmed.length > 1 ? pagination : undefined}
      error={trimmed.length > 1 ? error : undefined}
      onRetry={revalidate}
      searchBarPlaceholder="Search developer articles on daily.dev"
      onSearchTextChange={setQuery}
      throttle
      filtering={false}
      emptyTitle={trimmed.length > 1 ? "No posts found" : "Search daily.dev"}
      emptyDescription={trimmed.length > 1 ? "Try other words or a wider time range." : "Type at least two characters."}
      searchBarAccessory={
        <List.Dropdown tooltip="Published" value={time} onChange={setTime}>
          {TIME_RANGES.map((range) => (
            <List.Dropdown.Item key={range.title} title={range.title} value={range.value} />
          ))}
        </List.Dropdown>
      }
    />
  );
}

export default withDailyDevAuth(Command);
