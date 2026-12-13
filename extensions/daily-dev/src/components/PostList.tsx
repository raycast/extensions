import { Color, Icon, List } from "@raycast/api";
import { useState } from "react";
import { Post } from "../lib/api";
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
  emptyTitle: string;
  emptyDescription?: string;
  searchBarAccessory?: List.Props["searchBarAccessory"];
}

export function PostList(props: Props) {
  const [isShowingDetail, setIsShowingDetail] = useState(false);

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
      <List.EmptyView icon="extension-icon.png" title={props.emptyTitle} description={props.emptyDescription} />
      {props.posts.map((post) => (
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
