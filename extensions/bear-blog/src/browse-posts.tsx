import {
  Action,
  ActionPanel,
  Icon,
  LaunchProps,
  List,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { DeleteAction } from "./delete-action";
import { useSearchAll } from "./use-search-all";
import { PostFilter, statusOf } from "./bear-api";
import { bear } from "./connection";
import { DraftEditor, EditPostAction, PostLinks, PostView } from "./post-view";
import type { PostLaunchContext } from "./widget-actions";

const filters = {
  all: "All Posts and Pages",
  posts: "Posts Only",
  pages: "Pages Only",
  draft: "Drafts",
  scheduled: "Scheduled",
  published: "Published",
} as const;
const statuses = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
} as const;
type Filter = PostFilter;

function isFilter(value: unknown): value is Filter {
  return typeof value === "string" && Object.hasOwn(filters, value);
}

export default function BrowsePosts({
  launchContext,
}: LaunchProps<{ launchContext: PostLaunchContext }>) {
  const [filter, setFilter] = useState<Filter>(
    isFilter(launchContext?.filter) ? launchContext.filter : "all",
  );
  const { push } = useNavigation();
  const initialDraft = useRef(
    typeof launchContext?.editUid === "string"
      ? launchContext.editUid
      : undefined,
  );
  const [editing, setEditing] = useState(Boolean(initialDraft.current));

  // Keep the list under the editor for Esc, but defer its request until it's visible.
  useEffect(() => {
    const uid = initialDraft.current;
    if (!uid) return;
    initialDraft.current = undefined;
    push(<DraftEditor uid={uid} />, () => setEditing(false));
  }, [push]);

  return (
    <Posts
      key={filter}
      filter={filter}
      setFilter={setFilter}
      editing={editing}
    />
  );
}

function Posts({
  filter,
  setFilter,
  editing,
}: {
  filter: Filter;
  setFilter: (filter: Filter) => void;
  editing: boolean;
}) {
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState<number>();
  const abortable = useRef<AbortController | null>(null);
  const { data, isLoading, error, pagination, revalidate } = usePromise(
    (status: Filter) =>
      async ({ cursor }: { cursor?: number }) => {
        const page = await bear().posts(
          cursor ?? 1,
          status,
          abortable.current?.signal,
        );
        setTotal(page.count);
        return {
          data: page.posts,
          cursor: page.next_page,
          hasMore: page.next_page !== null,
        };
      },
    [filter],
    { abortable, execute: !editing },
  );
  const term = search.trim().toLowerCase();
  const { searchAll, setSearchAll, hasMore } = useSearchAll(
    pagination,
    isLoading,
    error,
  );

  const posts = data?.filter(
    (post) =>
      !term ||
      [post.title, post.slug, ...post.tags].some((text) =>
        text.toLowerCase().includes(term),
      ),
  );
  return (
    <List
      isLoading={editing || isLoading}
      searchBarPlaceholder="Filter by title, slug, or tag…"
      searchText={search}
      onSearchTextChange={(text) => {
        setSearch(text);
        if (!text.trim()) setSearchAll(false);
      }}
      filtering={false}
      pagination={term ? undefined : pagination}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Content Filter"
          value={filter}
          onChange={(value) => {
            if (isFilter(value)) setFilter(value);
          }}
        >
          {Object.entries(filters).map(([value, title]) => (
            <List.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={
          error
            ? "Could Not Load Posts"
            : isLoading
              ? "Loading Posts…"
              : term
                ? "No Matching Posts"
                : "No Posts or Pages"
        }
        description={
          error?.message ??
          (total === 0
            ? "Bear Blog returned 0 items for this filter."
            : undefined)
        }
        actions={
          <ActionPanel>
            <Action
              title="Refresh Posts"
              icon={Icon.RotateClockwise}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
      {posts && posts.length > 0 && (
        <List.Section
          title={filters[filter]}
          subtitle={String(total ?? posts.length)}
        >
          {posts.map((post) => {
            const status = statusOf(post);
            const date = post.published_date ?? post.last_modified;
            return (
              <List.Item
                key={post.uid}
                id={post.uid}
                title={post.title}
                icon={post.is_page ? Icon.Document : Icon.TextDocument}
                subtitle={post.slug ? "/" + post.slug : undefined}
                accessories={[
                  ...(post.is_page ? [{ text: "Page" }] : []),
                  { text: statuses[status] },
                  ...(date ? [{ date: new Date(date) }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Read Post"
                      icon={Icon.TextDocument}
                      target={<PostView post={post} onChanged={revalidate} />}
                    />
                    <EditPostAction post={post} onChanged={revalidate} />
                    <PostLinks post={post} />
                    <Action
                      title="Refresh Posts"
                      icon={Icon.RotateClockwise}
                      onAction={revalidate}
                    />
                    <DeleteAction
                      kind={post.is_page ? "Page" : "Post"}
                      name={post.title}
                      remove={() => bear().deletePost(post.uid)}
                      onDeleted={revalidate}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
      {term && hasMore && !searchAll && !isLoading && (
        <List.Item
          id="search-all"
          title="Search All Titles"
          icon={Icon.MagnifyingGlass}
          actions={
            <ActionPanel>
              <Action
                title="Search All Titles"
                icon={Icon.MagnifyingGlass}
                onAction={() => setSearchAll(true)}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
