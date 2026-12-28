import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fetchPosts, getPostUrl } from "../api/substack";

function browsePosts() {
  return launchCommand({ name: "browse-posts", type: LaunchType.UserInitiated });
}

export default function LatestPosts() {
  const {
    data: page,
    isLoading,
    error,
  } = usePromise(fetchPosts, [], {
    // Background refreshes cannot show the default failure toast.
    onError: (error) => console.error(error),
  });

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Browse Posts" icon={Icon.List} onAction={browsePosts} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={error ? "Could not load Raycast Weekly" : "No posts yet"} />
      {page?.posts.map((post) => (
        <Widget.List.Item
          key={post.id}
          id={String(post.id)}
          title={post.title}
          icon={post.cover_image || Icon.Document}
          accessories={[
            { text: new Date(post.post_date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={getPostUrl(post.slug)} />
              <Action.CopyToClipboard title="Copy Link" content={getPostUrl(post.slug)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
