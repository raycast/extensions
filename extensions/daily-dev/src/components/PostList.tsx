import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useMemo, useState } from "react";
import { errorMessage, Post, TOKEN_SETTINGS_URL } from "../lib/api";
import { postMarkdown, postTitle, relativeDate } from "../lib/format";
import { PostActions } from "./PostActions";

interface Props {
  posts: Post[];
  isLoading: boolean;
  pagination?: List.Props["pagination"];
  searchBarPlaceholder: string;
  onSearchTextChange?: (text: string) => void;
  throttle?: boolean;
  filtering?: boolean;
  bookmarks?: boolean;
  onChanged?: () => void;
  error?: Error;
  onRetry?: () => void;
  emptyTitle: string;
  emptyDescription?: string;
  searchBarAccessory?: List.Props["searchBarAccessory"];
}

export function PostList(props: Props) {
  const [isShowingDetail, setIsShowingDetail] = useState(false);
  // Feeds are paginated by cursor and a post can show up on two pages; React keys must stay unique.
  const posts = useMemo(() => {
    const byId = new Map<string, Post>();
    for (const post of props.posts) {
      if (!byId.has(post.id)) byId.set(post.id, post);
    }
    return [...byId.values()];
  }, [props.posts]);

  return (
    <List
      isLoading={props.isLoading}
      pagination={props.pagination}
      isShowingDetail={isShowingDetail}
      searchBarPlaceholder={props.searchBarPlaceholder}
      onSearchTextChange={props.onSearchTextChange}
      throttle={props.throttle}
      filtering={props.filtering}
      searchBarAccessory={props.searchBarAccessory}
    >
      {props.isLoading ? null : props.error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load posts"
          description={errorMessage(props.error)}
          actions={
            <ActionPanel>
              {props.onRetry && (
                <Action
                  title="Try Again"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={props.onRetry}
                />
              )}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser title="Manage API Tokens" icon={Icon.Key} url={TOKEN_SETTINGS_URL} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon="extension-icon.png" title={props.emptyTitle} description={props.emptyDescription} />
      )}
      {posts.map((post) => (
        <List.Item
          key={post.id}
          icon={post.source?.image ? { source: post.source.image } : Icon.Document}
          title={postTitle(post)}
          subtitle={isShowingDetail ? undefined : post.source?.name}
          accessories={
            isShowingDetail
              ? undefined
              : [
                  { icon: Icon.ArrowUp, text: String(post.numUpvotes ?? 0), tooltip: "Upvotes" },
                  { icon: Icon.Bubble, text: String(post.numComments ?? 0), tooltip: "Comments" },
                  { text: relativeDate(props.bookmarks ? post.bookmarkedAt : (post.publishedAt ?? post.createdAt)) },
                ]
          }
          detail={
            <List.Item.Detail
              markdown={postMarkdown(post)}
              metadata={
                <List.Item.Detail.Metadata>
                  {post.source && <List.Item.Detail.Metadata.Label title="Source" text={post.source.name} />}
                  {post.author && <List.Item.Detail.Metadata.Label title="Author" text={post.author.name} />}
                  {post.readTime ? (
                    <List.Item.Detail.Metadata.Label title="Read time" text={`${post.readTime} min`} />
                  ) : null}
                  <List.Item.Detail.Metadata.Label title="Upvotes" text={String(post.numUpvotes ?? 0)} />
                  <List.Item.Detail.Metadata.Label title="Comments" text={String(post.numComments ?? 0)} />
                  {post.tags?.length ? (
                    <List.Item.Detail.Metadata.TagList title="Tags">
                      {post.tags.slice(0, 6).map((tag) => (
                        <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} color={Color.Purple} />
                      ))}
                    </List.Item.Detail.Metadata.TagList>
                  ) : null}
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Link title="daily.dev" target={post.commentsPermalink} text="Discussion" />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <PostActions
              post={post}
              isBookmarked={props.bookmarks}
              isShowingDetail={isShowingDetail}
              onToggleDetail={() => setIsShowingDetail((value) => !value)}
              onChanged={props.onChanged}
            />
          }
        />
      ))}
    </List>
  );
}
