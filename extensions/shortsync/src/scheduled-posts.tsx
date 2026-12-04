import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";

import {
  APP_LINKS,
  cancelPost,
  FAILED_LOOKBACK_DAYS,
  listConnections,
  listFailedPosts,
  listScheduledPosts,
  publishPostNow,
  retryPost,
  withWorkspace,
} from "./lib/api";
import { COMMAND, openCommand } from "./lib/commands";
import { ErrorEmptyView, NO_WORKSPACES, showErrorToast } from "./lib/errors";
import { formatWhen, postText, truncate } from "./lib/format";
import { platformIcon, platformName } from "./lib/platforms";
import { POST_STATUS, type Connection, type Post } from "./lib/types";
import { useWorkspace, type WorkspaceState } from "./lib/workspace";

const VIEW = { Scheduled: "scheduled", Failed: "failed" } as const;
type View = (typeof VIEW)[keyof typeof VIEW];

const PAGE_SIZE = 50;

export default function ScheduledPosts() {
  const [view, setView] = useState<View>(VIEW.Scheduled);
  const ws = useWorkspace();
  const { workspaceId } = ws;

  const { data: connections = [] } = useCachedPromise(
    (id?: string) => withWorkspace(id, listConnections),
    [workspaceId],
    { execute: ws.ready, keepPreviousData: true },
  );
  const byId = useMemo(() => new Map(connections.map((c) => [c.id, c])), [connections]);

  const {
    data: posts = [],
    isLoading: postsLoading,
    error: postsError,
    pagination,
    revalidate,
    mutate,
  } = useCachedPromise(
    (v: View, id?: string) => async (options: { cursor?: string }) => {
      const res = await withWorkspace(id, () =>
        v === VIEW.Failed ? listFailedPosts(PAGE_SIZE, options.cursor) : listScheduledPosts(PAGE_SIZE, options.cursor),
      );
      const next = res.pagination?.next_cursor ?? undefined;
      return { data: res.data, hasMore: !!next, cursor: next };
    },
    [view, workspaceId],
    { execute: ws.ready, keepPreviousData: true },
  );
  const isLoading = ws.isLoading || postsLoading;
  const error = ws.error ?? postsError;
  const noWorkspaces = ws.isOrgKey && !ws.isLoading && !ws.error && ws.workspaces.length === 0;

  async function runAction(post: Post, label: string, action: () => Promise<unknown>, successTitle: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: label });
    try {
      await mutate(withWorkspace(workspaceId, action), {
        optimisticUpdate: (current) => current?.filter((p) => p.id !== post.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = successTitle;
    } catch (err) {
      await showErrorToast(err, toast);
    }
  }

  async function onPublishNow(post: Post) {
    const ok = await confirmAlert({
      title: "Publish this post now?",
      message: `It goes out to ${accountName(post, byId)} right away instead of ${formatWhen(post.scheduled_for)}.`,
      primaryAction: { title: "Publish Now" },
    });
    if (ok) await runAction(post, "Publishing", () => publishPostNow(post.id), "Publishing now");
  }

  async function onRetry(post: Post) {
    await runAction(post, "Retrying", () => retryPost(post.id), "Post queued again");
  }

  async function onCancel(post: Post) {
    const failed = post.status === POST_STATUS.Failed;
    const ok = await confirmAlert({
      title: failed ? "Remove this failed post?" : "Cancel this scheduled post?",
      message: failed
        ? "It's removed from your failed posts. Nothing is published."
        : `It won't be published to ${accountName(post, byId)}. Your media stays in the ShortSync library.`,
      icon: Icon.Trash,
      primaryAction: { title: failed ? "Remove Post" : "Cancel Post", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: failed ? "Keep" : "Keep Scheduled" },
    });
    if (ok) await runAction(post, "Cancelling", () => cancelPost(post.id), failed ? "Post removed" : "Post cancelled");
  }

  const isFailedView = view === VIEW.Failed;

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={posts.length > 0}
      navigationTitle={ws.workspace ? `Scheduled Posts in ${ws.workspace.name}` : undefined}
      searchBarPlaceholder={isFailedView ? "Search failed posts" : "Search scheduled posts"}
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={view} onChange={(v) => setView(v as View)}>
          <List.Dropdown.Item value={VIEW.Scheduled} title="Scheduled" icon={Icon.Calendar} />
          <List.Dropdown.Item value={VIEW.Failed} title="Failed" icon={Icon.ExclamationMark} />
        </List.Dropdown>
      }
    >
      {noWorkspaces ? (
        <List.EmptyView icon={Icon.TwoPeople} title={NO_WORKSPACES.title} description={NO_WORKSPACES.message} />
      ) : error && posts.length === 0 ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={isFailedView ? Icon.CheckCircle : Icon.Calendar}
          title={isFailedView ? "No failed posts" : "Nothing scheduled"}
          description={
            isFailedView
              ? `No posts failed in the last ${FAILED_LOOKBACK_DAYS} days.`
              : "Schedule a post and it shows up here."
          }
          actions={
            <ActionPanel>
              <Action title="Create Post" icon={Icon.Plus} onAction={openCreatePost} />
              <Action.OpenInBrowser title="Open ShortSync" url={APP_LINKS.dashboard()} />
              <WorkspaceSubmenu ws={ws} />
            </ActionPanel>
          }
        />
      )}

      {posts.map((post) => {
        const text = postText(post);
        const connection = byId.get(post.connection_id);
        // Rows from the previous view stay on screen while the other view
        // loads, so each row takes its actions from its own status.
        const failed = post.status === POST_STATUS.Failed;
        return (
          <List.Item
            key={post.id}
            icon={platformIcon(post.platform)}
            title={text ? truncate(text, 60) : "No caption"}
            keywords={[platformName(post.platform), connection?.display_name ?? ""].filter(Boolean)}
            accessories={
              failed
                ? [{ icon: { source: Icon.ExclamationMark, tintColor: Color.Red }, tooltip: post.error?.message }]
                : [{ text: formatWhen(post.scheduled_for) }]
            }
            detail={<PostDetail post={post} connection={connection} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser
                    title="Open in ShortSync"
                    url={failed ? APP_LINKS.failed() : APP_LINKS.scheduled()}
                  />
                  {failed ? (
                    <Action title="Retry Now" icon={Icon.ArrowClockwise} onAction={() => onRetry(post)} />
                  ) : (
                    <Action title="Publish Now" icon={Icon.Upload} onAction={() => onPublishNow(post)} />
                  )}
                  {text ? <Action.CopyToClipboard title="Copy Caption" content={text} /> : null}
                  {failed && post.error?.message ? (
                    <Action.CopyToClipboard title="Copy Error" content={post.error.message} />
                  ) : null}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title={failed ? "Remove Failed Post" : "Cancel Post"}
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => onCancel(post)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Create Post"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    onAction={openCreatePost}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                  <WorkspaceSubmenu ws={ws} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function PostDetail({ post, connection }: { post: Post; connection?: Connection }) {
  const text = postText(post);
  const markdown = [post.title && post.caption ? `**${post.title}**` : "", text || "_No caption_"]
    .filter(Boolean)
    .join("\n\n");
  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title="Platform"
            text={platformName(post.platform)}
            icon={platformIcon(post.platform)}
          />
          {connection?.display_name ? (
            <List.Item.Detail.Metadata.Label title="Account" text={connection.display_name} />
          ) : null}
          {post.status === POST_STATUS.Failed ? (
            <>
              <List.Item.Detail.Metadata.TagList title="Status">
                <List.Item.Detail.Metadata.TagList.Item text="Failed" color={Color.Red} />
              </List.Item.Detail.Metadata.TagList>
              {post.error?.message ? <List.Item.Detail.Metadata.Label title="Error" text={post.error.message} /> : null}
              <List.Item.Detail.Metadata.Label title="Created" text={formatWhen(post.created_at)} />
            </>
          ) : (
            <>
              <List.Item.Detail.Metadata.Label title="Scheduled For" text={formatWhen(post.scheduled_for)} />
              {post.moved?.original_scheduled_for ? (
                <List.Item.Detail.Metadata.Label
                  title="Moved From"
                  text={`${formatWhen(post.moved.original_scheduled_for)} (daily limit)`}
                />
              ) : null}
            </>
          )}
          <List.Item.Detail.Metadata.Label title="Media" text={post.upload_id ? "Image or video" : "Text only"} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function accountName(post: Post, byId: Map<string, Connection>): string {
  const connection = byId.get(post.connection_id);
  const platform = platformName(post.platform);
  return connection?.display_name ? `${platform} (${connection.display_name})` : platform;
}

/** Workspace switcher for organization keys with more than one workspace. */
function WorkspaceSubmenu({ ws }: { ws: WorkspaceState }) {
  if (!ws.isOrgKey || ws.workspaces.length < 2) return null;
  return (
    <ActionPanel.Submenu
      title="Switch Workspace"
      icon={Icon.TwoPeople}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "w" },
        Windows: { modifiers: ["ctrl", "shift"], key: "w" },
      }}
    >
      {ws.workspaces.map((w) => (
        <Action
          key={w.id}
          title={w.name}
          icon={w.id === ws.workspaceId ? Icon.CheckCircle : Icon.Circle}
          onAction={() => ws.setWorkspaceId(w.id)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

function openCreatePost() {
  return openCommand(COMMAND.CreatePost);
}
