import type PublishQ from "@publishq/sdk";
import type { Media, Post, PostAccount, PostStatus } from "@publishq/sdk";
import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { ApiKeyRequired } from "./components/api-key-required";
import { EditPostForm } from "./components/edit-post-form";
import { launchCreatePost } from "./components/launch-create-post";
import { ListLoadError } from "./components/load-error";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { postUrl, POSTS_URL, PublishQApiError, unwrap } from "./lib/api";
import { canEditPost, retryableAccounts } from "./lib/edit-post";
import { chunkIds, mediaMarkdown } from "./lib/media";
import { canDeletePost, platformLabel, POST_STATUSES, postDate, postTitle, STATUS_LABELS } from "./lib/posts";
import { postMetricRows } from "./lib/stats";
import { platformIcon, STATUS_COLORS, statusIcon } from "./lib/ui";

const PAGE_SIZE = 50;

function formatDate(date: Date) {
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function postMarkdown(post: Post, media: Media[]) {
  const text = post.content.trim() ? post.content.replace(/\n/g, "  \n") : "_No text_";
  const failure = post.accounts.find((account) => account.failure)?.failure;
  const parts = [text];
  if (media.length > 0) parts.push(mediaMarkdown(media));
  if (failure) parts.push(`---\n\n**${failure.title}**  \n${failure.whatToDo}`);
  return parts.join("\n\n");
}

function PostDetail({ client, post, media }: { client: PublishQ; post: Post; media: Media[] }) {
  const isPublished = post.accounts.some((account) => account.status === "PUBLISHED");
  const { data: analytics } = useCachedPromise(async (id: string) => unwrap(client.posts.getAnalytics(id)), [post.id], {
    execute: isPublished,
    failureToastOptions: { title: "Could not load post stats" },
  });

  return (
    <List.Item.Detail
      markdown={postMarkdown(post, media)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item
              text={STATUS_LABELS[post.status]}
              color={STATUS_COLORS[post.status]}
            />
          </List.Item.Detail.Metadata.TagList>
          {post.scheduledAt && (
            <List.Item.Detail.Metadata.Label title="Scheduled" text={formatDate(new Date(post.scheduledAt))} />
          )}
          {post.publishedAt && (
            <List.Item.Detail.Metadata.Label title="Published" text={formatDate(new Date(post.publishedAt))} />
          )}
          <List.Item.Detail.Metadata.Label title="Created" text={formatDate(new Date(post.createdAt))} />
          {post.mediaIds?.length ? (
            <List.Item.Detail.Metadata.Label title="Media" text={String(post.mediaIds.length)} />
          ) : null}
          {analytics && (
            <>
              <List.Item.Detail.Metadata.Separator />
              {postMetricRows(analytics.totals).map((row) => (
                <List.Item.Detail.Metadata.Label key={row.label} title={row.label} text={row.value} />
              ))}
            </>
          )}
          <List.Item.Detail.Metadata.Separator />
          {post.accounts.map((account) =>
            account.externalUrl ? (
              <List.Item.Detail.Metadata.Link
                key={account.accountId}
                title={`${platformLabel(account.platform)} · ${STATUS_LABELS[account.status]}`}
                text={account.accountName}
                target={account.externalUrl}
              />
            ) : (
              <List.Item.Detail.Metadata.Label
                key={account.accountId}
                title={`${platformLabel(account.platform)} · ${STATUS_LABELS[account.status]}`}
                text={account.accountName}
                icon={platformIcon(account.platform)}
              />
            ),
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

async function runWithToast(title: string, success: string, failure: string, action: () => Promise<unknown>) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await action();
    toast.style = Toast.Style.Success;
    toast.title = success;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = failure;
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

function SearchPosts({ client }: ClientProps) {
  const [status, setStatus] = useState<PostStatus | "ALL">("ALL");

  const { data, isLoading, error, pagination, mutate, revalidate } = useCachedPromise(
    (current: PostStatus | "ALL") =>
      async (options: { page: number }): Promise<{ data: Post[]; hasMore: boolean }> => {
        const { posts, pagination } = await unwrap(
          client.posts.list({
            page: options.page + 1,
            limit: PAGE_SIZE,
            ...(current === "ALL" ? {} : { status: current }),
          }),
        );
        return { data: posts, hasMore: pagination.hasNext };
      },
    [status],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load your posts" } },
  );

  const mediaIds = useMemo(() => (data ?? []).flatMap((post) => post.mediaIds ?? []), [data]);
  const { data: mediaById } = useCachedPromise(
    async (ids: string[]) => {
      const pages = await Promise.all(
        chunkIds(ids).map((chunk) => unwrap(client.media.list({ ids: chunk, limit: chunk.length }))),
      );
      return Object.fromEntries(pages.flatMap((page) => page.media).map((item) => [item.id, item]));
    },
    [mediaIds],
    {
      execute: mediaIds.length > 0,
      keepPreviousData: true,
      failureToastOptions: { title: "Could not load post media" },
    },
  );

  if (error instanceof PublishQApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  const posts: Post[] = data ?? [];
  const mediaFor = (post: Post): Media[] =>
    (post.mediaIds ?? []).map((id) => mediaById?.[id]).filter((item): item is Media => Boolean(item));

  async function deletePost(post: Post) {
    const confirmed = await confirmAlert({
      title: "Delete this post?",
      message: postTitle(post),
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await runWithToast("Deleting post…", "Post deleted", "Could not delete the post", () =>
      mutate(unwrap(client.posts.delete(post.id)), {
        optimisticUpdate: (current) => current?.filter((item) => item.id !== post.id),
      }),
    );
  }

  async function publishNow(post: Post) {
    const confirmed = await confirmAlert({
      title: "Publish this draft now?",
      message: postTitle(post),
      primaryAction: { title: "Publish Now" },
    });
    if (!confirmed) return;
    await runWithToast("Publishing…", "Publishing now", "Could not publish the post", () =>
      mutate(unwrap(client.posts.update(post.id, { publishNow: true }))),
    );
  }

  async function retry(post: Post, account: PostAccount) {
    if (account.failure?.checkPlatformFirst) {
      const confirmed = await confirmAlert({
        title: `Check ${platformLabel(account.platform)} first`,
        message: "This post may already be live there. Retrying can publish a second copy.",
        primaryAction: { title: "Retry Anyway" },
      });
      if (!confirmed) return;
    }
    await runWithToast(
      `Retrying on ${platformLabel(account.platform)}…`,
      "Retry started",
      "Could not retry the post",
      () => mutate(unwrap(client.posts.retryAccount(post.id, account.accountId))),
    );
  }

  const createPost = () => launchCreatePost();

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={posts.length > 0}
      pagination={pagination}
      searchBarPlaceholder="Search posts"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by status"
          value={status}
          onChange={(value) => setStatus(value as PostStatus | "ALL")}
        >
          <List.Dropdown.Item title="All Posts" value="ALL" icon={Icon.List} />
          {POST_STATUSES.map((value) => (
            <List.Dropdown.Item key={value} title={STATUS_LABELS[value]} value={value} icon={statusIcon(value)} />
          ))}
        </List.Dropdown>
      }
    >
      {error && posts.length === 0 ? (
        <ListLoadError title="Could not load your posts" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Document}
          title={status === "ALL" ? "No posts yet" : `No ${STATUS_LABELS[status].toLowerCase()} posts`}
          description="Create one with the Create Post command."
          actions={
            <ActionPanel>
              <Action title="Create Post" icon={Icon.Plus} onAction={createPost} />
              <Action.OpenInBrowser title="Open PublishQ" url={POSTS_URL} />
            </ActionPanel>
          }
        />
      )}
      {posts.map((post) => (
        <List.Item
          key={post.id}
          icon={statusIcon(post.status)}
          title={postTitle(post)}
          keywords={[
            STATUS_LABELS[post.status],
            ...post.accounts.flatMap((account) => [account.accountName, platformLabel(account.platform)]),
          ]}
          accessories={[
            ...(post.mediaIds?.length ? [{ icon: Icon.Image, text: String(post.mediaIds.length) }] : []),
            { date: postDate(post), tooltip: STATUS_LABELS[post.status] },
          ]}
          detail={<PostDetail client={client} post={post} media={mediaFor(post)} />}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.OpenInBrowser title="Open in PublishQ" url={postUrl(post.id)} />
                {canEditPost(post) && (
                  <Action.Push
                    title="Edit Post"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<EditPostForm client={client} post={post} onUpdated={revalidate} />}
                  />
                )}
                {post.status === "DRAFT" && post.source !== "IMPORTED" && (
                  <Action title="Publish Now" icon={Icon.Upload} onAction={() => publishNow(post)} />
                )}
                {post.accounts
                  .filter((account) => account.externalUrl)
                  .map((account) => (
                    <Action.OpenInBrowser
                      key={account.accountId}
                      title={`Open on ${platformLabel(account.platform)}`}
                      icon={platformIcon(account.platform)}
                      url={account.externalUrl as string}
                    />
                  ))}
                {mediaFor(post).map((item, index) => (
                  <Action.OpenInBrowser
                    key={item.id}
                    title={`Open ${item.type === "VIDEO" ? "Video" : "Image"} ${index + 1}`}
                    icon={item.type === "VIDEO" ? Icon.Video : Icon.Image}
                    url={item.url}
                  />
                ))}
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action.CopyToClipboard
                  title="Copy Text"
                  content={post.content}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action.CopyToClipboard title="Copy PublishQ Link" content={postUrl(post.id)} />
              </ActionPanel.Section>
              {retryableAccounts(post).length > 0 && (
                <ActionPanel.Section>
                  {retryableAccounts(post).map((account) => (
                    <Action
                      key={`retry-${account.accountId}`}
                      title={`Retry on ${platformLabel(account.platform)}`}
                      icon={Icon.RotateClockwise}
                      onAction={() => retry(post, account)}
                    />
                  ))}
                </ActionPanel.Section>
              )}
              <ActionPanel.Section>
                <Action
                  title="Create Post"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  onAction={createPost}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                {canDeletePost(post) && (
                  <Action
                    title="Delete Post"
                    icon={{ source: Icon.Trash, tintColor: Color.Red }}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => deletePost(post)}
                  />
                )}
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default withApiKey(SearchPosts);
