import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { escapeMarkdownText, formatShortDate, modShortcut } from "../lib/format";
import { inspectTopic } from "../lib/service";
import type { ExtensionPreferences, ForumPost } from "../lib/types";
import { useSessionVersion } from "../lib/use-session-version";
import { ErrorEmptyView, RuTrackerCommonSection } from "./CommonActions";

interface TopicPostsViewProps {
  topicId: number;
  topicTitle: string;
  initialPage?: number;
}

function buildPostMarkdown(post: ForumPost): string {
  const parts: string[] = [
    `## #${post.post_number ?? post.post_id} · ${escapeMarkdownText(post.author)}`,
    post.text || "_No text content in this post._",
  ];
  return parts.join("\n\n");
}

/** Pushed view displaying topic posts and comments with split Detail reader and page navigation. */
export function TopicPostsView({ topicId, topicTitle, initialPage = 1 }: TopicPostsViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const sessionVersion = useSessionVersion();
  const [page, setPage] = useState(initialPage);

  const { data, error, isLoading, revalidate } = usePromise(
    async (tid: number, currentPage: number, _sv: number) => {
      void _sv;
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return inspectTopic(prefs, {
        topicRef: tid,
        page: currentPage,
        signal: abortable.current?.signal,
      });
    },
    [topicId, page, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Topic Posts" },
    },
  );

  const posts = data?.posts ?? [];
  const shortTitle = topicTitle.length > 38 ? `${topicTitle.slice(0, 37)}…` : topicTitle;

  function goToPage(targetPage: number) {
    if (targetPage === page) {
      void revalidate();
    } else {
      setPage(targetPage);
    }
  }

  return (
    <List
      isLoading={isLoading}
      filtering={true}
      isShowingDetail={posts.length > 0}
      navigationTitle={`Posts · ${shortTitle}`}
      searchBarPlaceholder="Filter posts by author or text..."
    >
      {error && !data ? (
        <ErrorEmptyView error={error} onRefresh={revalidate} />
      ) : !isLoading && posts.length === 0 ? (
        <List.EmptyView
          icon={Icon.Bubble}
          title="No Posts Available"
          description={data?.fallback_notice || "No posts were returned for this topic page."}
          actions={
            <ActionPanel>
              <RuTrackerCommonSection onRefresh={revalidate} primaryRefresh={true} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title="Topic Posts"
          subtitle={data ? `Page ${data.page} of ${data.total_pages} · ${posts.length} posts` : undefined}
        >
          {posts.map((post) => (
            <List.Item
              key={post.post_id}
              icon={post.is_op ? { source: Icon.Star, tintColor: Color.Blue } : Icon.Person}
              title={post.author}
              subtitle={post.is_op ? "Original Post" : `#${post.post_number ?? post.post_id}`}
              keywords={[post.author, post.text.slice(0, 200)]}
              accessories={post.date ? [{ text: formatShortDate(post.date) }] : undefined}
              detail={
                <List.Item.Detail
                  markdown={buildPostMarkdown(post)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Author" text={post.author} />
                      {post.author_role && <List.Item.Detail.Metadata.Label title="Role" text={post.author_role} />}
                      {post.date && (
                        <List.Item.Detail.Metadata.Label title="Posted" text={formatShortDate(post.date)} />
                      )}
                      <List.Item.Detail.Metadata.Label title="Post ID" text={`#${post.post_id}`} />
                      {post.total_spoilers ? (
                        <List.Item.Detail.Metadata.Label title="Spoilers" text={String(post.total_spoilers)} />
                      ) : null}
                      {post.total_images ? (
                        <List.Item.Detail.Metadata.Label title="Images" text={String(post.total_images)} />
                      ) : null}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Post">
                    <Action.OpenInBrowser title="Open Post in Browser" url={post.url} />
                    <Action.CopyToClipboard title="Copy Post Text" content={post.text} />
                    <Action.CopyToClipboard
                      title="Copy Post URL"
                      content={post.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  {data && data.total_pages > 1 && (
                    <ActionPanel.Section title="Pages">
                      {data.has_next && (
                        <Action
                          title={`Next Page (${data.page + 1} / ${data.total_pages})`}
                          icon={Icon.ArrowRight}
                          shortcut={modShortcut(["shift"], "n")}
                          onAction={() => goToPage(data.page + 1)}
                        />
                      )}
                      {data.page > 1 && (
                        <Action
                          title={`Previous Page (${data.page - 1} / ${data.total_pages})`}
                          icon={Icon.ArrowLeft}
                          shortcut={modShortcut(["shift"], "b")}
                          onAction={() => goToPage(Math.max(1, data.page - 1))}
                        />
                      )}
                    </ActionPanel.Section>
                  )}
                  <RuTrackerCommonSection onRefresh={revalidate} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
