import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  type Image,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { EditPostForm } from "./components/edit-post-form";
import { PostForm } from "./components/post-form";
import { RetryActions } from "./components/retry-actions";
import { deletePost, listPosts, listUpcomingPosts, updatePost } from "./lib/api";
import { formatDay, formatTime, formatWhen } from "./lib/dates";
import { isVideo } from "./lib/media";
import { getPlatformIcon, getPlatformName, joinPlatforms } from "./lib/platforms";
import {
  describeSaved,
  getPostUrl,
  getTargets,
  hasTime,
  isDeletable,
  isEditable,
  type Target,
  toMarkdown,
} from "./lib/posts";
import { showError } from "./lib/show-error";
import type { Post, PostFilter } from "./lib/types";
import { useOneAtATime } from "./lib/use-one-at-a-time";

const VIEWS: { value: PostFilter; title: string; empty: string }[] = [
  { value: "scheduled", title: "Scheduled", empty: "Nothing Is Scheduled" },
  { value: "draft", title: "Drafts", empty: "No Drafts" },
  { value: "published", title: "Published", empty: "Nothing Published Yet" },
  { value: "failed", title: "Failed", empty: "No Failed Posts" },
];

const STATUS: Record<string, { text: string; icon: Image.ImageLike }> = {
  draft: { text: "Draft", icon: { source: Icon.Document, tintColor: Color.SecondaryText } },
  scheduled: { text: "Scheduled", icon: { source: Icon.Clock, tintColor: Color.Blue } },
  published: { text: "Published", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  failed: { text: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
};
/** Files on their way up, or the post going out right now. */
const IN_PROGRESS = { text: "In Progress", icon: { source: Icon.CircleProgress50, tintColor: Color.Blue } };

export default function ViewPosts() {
  const [view, setView] = useState<PostFilter>("scheduled");
  const { data, error, isLoading, pagination, revalidate } = useCachedPromise(
    (filter: PostFilter) =>
      async ({ cursor }: { cursor?: string }) => {
        if (filter === "scheduled") {
          return { data: await listUpcomingPosts(), hasMore: false };
        }
        const { posts, nextCursor } = await listPosts(filter, cursor);
        return { data: posts, hasMore: nextCursor !== null, cursor: nextCursor ?? undefined };
      },
    [view],
    { onError: (error) => void showError(error, "Couldn't load your posts") },
  );
  const posts = data ?? [];
  // The hook's types say a list has no error once it stops loading. It does.
  const loadError: Error | undefined = error;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={posts.length > 0}
      pagination={pagination}
      searchBarAccessory={
        <List.Dropdown onChange={(value) => setView(value as PostFilter)} storeValue tooltip="Which Posts to Show">
          {VIEWS.map(({ value, title }) => (
            <List.Dropdown.Item key={value} title={title} value={value} />
          ))}
        </List.Dropdown>
      }
      searchBarPlaceholder="Filter by text, account or app"
    >
      {!isLoading && loadError && (
        <List.EmptyView
          actions={
            <ActionPanel>
              <RetryActions error={loadError} onRetry={revalidate} />
            </ActionPanel>
          }
          description={loadError.message}
          icon={Icon.Warning}
          title="Couldn't Load Your Posts"
        />
      )}
      {!isLoading && !loadError && (
        <List.EmptyView
          actions={
            <ActionPanel>
              <NewPostAction onSaved={revalidate} />
            </ActionPanel>
          }
          description="Press ↵ to write a post."
          icon={Icon.Calendar}
          title={
            posts.length > 0 ? "No Post Matches" : (VIEWS.find(({ value }) => value === view)?.empty ?? "No Posts")
          }
        />
      )}
      {groupByDay(posts).map(([day, dayPosts]) => (
        <List.Section key={day} title={day}>
          {dayPosts.map((post) => (
            <PostItem key={post.id} onChanged={revalidate} post={post} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

/** The posts under their day, in the order they came. Drafts without one go together. */
function groupByDay(posts: Post[]): [string, Post[]][] {
  const days = new Map<string, Post[]>();
  for (const post of posts) {
    const day = hasTime(post) ? formatDay(new Date(post.scheduledFor)) : "No Date";
    days.set(day, [...(days.get(day) ?? []), post]);
  }
  return [...days];
}

function PostItem({ post, onChanged }: { post: Post; onChanged: () => void }) {
  const targets = getTargets(post);
  const caption = post.caption?.trim() ?? "";
  return (
    <List.Item
      accessories={hasTime(post) ? [{ text: formatTime(new Date(post.scheduledFor)) }] : []}
      actions={<PostActions onChanged={onChanged} post={post} targets={targets} />}
      detail={<PostDetail post={post} targets={targets} />}
      icon={targets[0] ? getPlatformIcon(targets[0].platform) : Icon.Document}
      keywords={[
        ...caption.split(/\s+/),
        ...targets.flatMap(({ platform, username }) => [getPlatformName(platform), username]),
      ]}
      title={caption.split("\n")[0] || (post.mediaUrls?.some(isVideo) ? "Video" : "Photo")}
    />
  );
}

function PostDetail({ post, targets }: { post: Post; targets: Target[] }) {
  const media = post.mediaUrls ?? [];
  const photo = media.find((url) => !isVideo(url));
  const markdown = [
    ...targets
      .filter(({ failureReason }) => failureReason)
      .map(({ platform, failureReason }) => `**${getPlatformName(platform)}:** ${toMarkdown(failureReason ?? "")}`),
    toMarkdown(post.caption ?? ""),
    photo ? `![](${photo}?raycast-height=220)` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          {hasTime(post) && (
            <List.Item.Detail.Metadata.Label text={formatWhen(new Date(post.scheduledFor))} title="When" />
          )}
          {media.length > 0 && <List.Item.Detail.Metadata.Label text={describeMedia(media)} title="Media" />}
          {post.createdVia && <List.Item.Detail.Metadata.Label text={post.createdVia} title="Made With" />}
          {targets.length > 0 && <List.Item.Detail.Metadata.Separator />}
          {targets.map((target) => (
            <List.Item.Detail.Metadata.Label
              icon={(STATUS[target.status] ?? IN_PROGRESS).icon}
              key={target.id}
              text={(STATUS[target.status] ?? IN_PROGRESS).text}
              title={`${getPlatformName(target.platform)} · ${target.username}`}
            />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function describeMedia(media: string[]): string {
  if (media.some(isVideo)) {
    return "1 video";
  }
  return media.length === 1 ? "1 photo" : `${media.length} photos`;
}

function PostActions({ post, targets, onChanged }: { post: Post; targets: Target[]; onChanged: () => void }) {
  const live = targets.filter(({ publishedUrl }) => publishedUrl);
  const editable = isEditable(post);
  const runOnce = useOneAtATime();

  async function publishNow() {
    const accounts = joinPlatforms(targets.map(({ platform }) => platform));
    const isConfirmed = await confirmAlert({
      title: "Publish this post now?",
      message: `It goes out on ${accounts} right away.`,
      icon: Icon.Airplane,
      primaryAction: { title: "Publish Now" },
    });
    if (!isConfirmed) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Sending your post" });
    try {
      const saved = await updatePost(post.id, { postNow: true });
      toast.style = Toast.Style.Success;
      toast.title = describeSaved(saved, "now");
      onChanged();
    } catch (error) {
      await showError(error, "Your post wasn't published");
    }
  }

  async function remove() {
    const isConfirmed = await confirmAlert({
      title: post.status === "draft" ? "Delete this draft?" : "Delete this post?",
      message: "You can't undo this.",
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting" });
    try {
      await deletePost(post.id);
      toast.style = Toast.Style.Success;
      toast.title = "Deleted";
      onChanged();
    } catch (error) {
      await showError(error, "It wasn't deleted");
    }
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {live.map(({ id, platform, publishedUrl }) => (
          <Action.OpenInBrowser
            icon={getPlatformIcon(platform)}
            key={id}
            title={`Open on ${getPlatformName(platform)}`}
            url={publishedUrl ?? ""}
          />
        ))}
        {editable && (
          <Action.Push icon={Icon.Pencil} target={<EditPostForm onSaved={onChanged} post={post} />} title="Edit Post" />
        )}
        <Action.OpenInBrowser
          icon={Icon.Globe}
          shortcut={Keyboard.Shortcut.Common.Open}
          title="Open in Postrippl"
          url={getPostUrl(post)}
        />
        {editable && targets.length > 0 && (
          <Action
            icon={Icon.Airplane}
            onAction={() => runOnce(publishNow)}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "return" },
              Windows: { modifiers: ["ctrl", "shift"], key: "return" },
            }}
            title="Publish Now"
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <NewPostAction onSaved={onChanged} />
        {post.caption && (
          <Action.CopyToClipboard
            icon={Icon.Clipboard}
            content={post.caption}
            shortcut={Keyboard.Shortcut.Common.Copy}
            title="Copy Text"
          />
        )}
        <Action
          icon={Icon.ArrowClockwise}
          onAction={onChanged}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          title="Refresh"
        />
      </ActionPanel.Section>
      {isDeletable(post) && (
        <ActionPanel.Section>
          <Action
            icon={Icon.Trash}
            onAction={() => runOnce(remove)}
            shortcut={Keyboard.Shortcut.Common.Remove}
            style={Action.Style.Destructive}
            title={post.status === "draft" ? "Delete Draft" : "Delete Post"}
          />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );
}

function NewPostAction({ onSaved }: { onSaved: () => void }) {
  return (
    <Action.Push
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<PostForm onSaved={onSaved} />}
      title="New Post"
    />
  );
}
