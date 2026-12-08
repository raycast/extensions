import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { NETWORK_LABELS, ScheduledPost, SupaBirdError, api, errorMessage } from "./api";

type Page = { data: ScheduledPost[]; has_more: boolean; next_cursor: string | null };

export default function Command() {
  const { isLoading, data, error, pagination, revalidate, mutate } = usePromise(
    () =>
      async ({ cursor }: { page: number; cursor?: string }) => {
        const { data } = await api<Page>("GET", "/posts/scheduled", { query: { limit: 25, cursor } });
        return { data: data.data, hasMore: data.has_more, cursor: data.next_cursor ?? undefined };
      },
    [],
    {
      onError: (error) => {
        showToast({
          style: Toast.Style.Failure,
          title: "Could not load scheduled posts",
          message: errorMessage(error),
        });
      },
    },
  );

  async function unschedule(post: ScheduledPost) {
    const confirmed = await confirmAlert({
      title: "Unschedule this post?",
      message: "It will not be published and moves to your SupaBird drafts.",
      primaryAction: { title: "Unschedule", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: "Unscheduling" });
    try {
      await mutate(api("DELETE", `/posts/${post.id}`), {
        optimisticUpdate: (current) => (current ?? []).filter((item) => item.id !== post.id),
        shouldRevalidateAfter: false,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Post unscheduled";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not unschedule the post";
      toast.message = errorMessage(error);
    }
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={!error}
      searchBarPlaceholder="Search scheduled posts…"
    >
      {error ? (
        <List.EmptyView
          title="Could Not Load Scheduled Posts"
          description={errorMessage(error)}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {error instanceof SupaBirdError && error.status === 401 && (
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              )}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title="No Scheduled Posts"
          description="Posts you schedule in SupaBird show up here."
          icon={Icon.Calendar}
        />
      )}
      {(data ?? []).map((post) => (
        <List.Item
          key={post.id}
          title={post.text || "(no text)"}
          accessories={post.networks.map((network) => ({
            tag: { value: NETWORK_LABELS[network] ?? network, color: Color.Orange },
          }))}
          detail={
            <List.Item.Detail
              markdown={post.text}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Scheduled For"
                    text={new Date(post.scheduled_at).toLocaleString()}
                  />
                  <List.Item.Detail.Metadata.TagList title="Networks">
                    {post.networks.map((network) => (
                      <List.Item.Detail.Metadata.TagList.Item key={network} text={NETWORK_LABELS[network] ?? network} />
                    ))}
                  </List.Item.Detail.Metadata.TagList>
                  {post.social_set && <List.Item.Detail.Metadata.Label title="Account" text={post.social_set.name} />}
                  {post.kind === "repost" && <List.Item.Detail.Metadata.Label title="Type" text="Repost" />}
                  {post.thread_part_count && post.thread_part_count > 1 && (
                    <List.Item.Detail.Metadata.Label title="Thread Parts" text={String(post.thread_part_count)} />
                  )}
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action
                title="Unschedule Post"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={{ macOS: { modifiers: ["ctrl"], key: "x" }, Windows: { modifiers: ["ctrl"], key: "x" } }}
                onAction={() => unschedule(post)}
              />
              <Action.CopyToClipboard title="Copy Post Text" content={post.text} />
              <Action
                title="Reload"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action.OpenInBrowser title="Open SupaBird" url="https://x.supabird.io" />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
