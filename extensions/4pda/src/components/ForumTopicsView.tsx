import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { fourPda } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { useScopedRequestState } from "../lib/hooks";
import { formatCount, formatDisplayDate, modShortcut } from "../lib/markdown";
import { buildForumPageUrl } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";
import { JumpToPageForm } from "./TopicForms";
import { TopicReaderView } from "./TopicReaderView";
import { UserProfileView } from "./UserProfileView";

type ForumSortOption = "last_post" | "posts" | "views" | "start_date" | "title";

interface ForumTopicsViewProps {
  forumId: number;
  initialTitle?: string;
}

/** Pushed paginated topic & subforum browser for any 4PDA forum (`showforum=<id>`). */
export function ForumTopicsView({ forumId, initialTitle }: ForumTopicsViewProps) {
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<ForumSortOption>("last_post");
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${forumId}|${page}|${sortKey}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (fid: number, pg: number, sort: ForumSortOption) => {
      const key = `${fid}|${pg}|${sort}`;
      activeFetchKeyRef.current = key;
      const sortBy = sort === "title" ? "A-Z" : "Z-A";
      const result = await fourPda.getSubforumPage({
        forumId: fid,
        page: pg,
        sortKey: sort,
        sortBy,
        signal: abortable.current?.signal,
      });
      return { key, result };
    },
    [forumId, page, sortKey],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Forum Topics",
      },
    },
  );

  const pageData = data?.key === requestKey ? data.result : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const effectiveLoading = isKeyLoading(true);
  const title = pageData?.title || initialTitle || `Forum #${forumId}`;
  const totalPages = pageData?.total_pages ?? 1;
  const forumUrl = pageData?.url || buildForumPageUrl(forumId, page, { sort_key: sortKey });

  const subforums = page === 1 ? (pageData?.subforums ?? []) : [];
  const topics = pageData?.topics ?? [];
  const pinnedTopics = topics.filter((t) => t.section === "announcement" || t.section === "pinned" || t.is_pinned);
  const regularTopics = topics.filter((t) => !(t.section === "announcement" || t.section === "pinned" || t.is_pinned));

  async function handleAddForumFavorite() {
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Adding Forum to Favorites...",
      });
      const res = await fourPda.addFavorite({ forumId });
      if (!res.ok) {
        throw new Error(res.error || "Could not add forum to favorites.");
      }
      toast.style = Toast.Style.Success;
      toast.title = "Forum Added to Favorites";
      toast.message = title;
    } catch (err) {
      const info = getErrorDescription(err);
      await showFailureToast(err, { title: info.title });
    }
  }

  function renderTopicItem(topic: (typeof topics)[number]) {
    const icon = topic.is_closed
      ? { source: Icon.Lock, tintColor: Color.SecondaryText }
      : topic.is_pinned || topic.section === "pinned" || topic.section === "announcement"
        ? { source: Icon.Pin, tintColor: Color.Blue }
        : topic.has_unread
          ? { source: Icon.Dot, tintColor: Color.Orange }
          : { source: Icon.Document, tintColor: Color.SecondaryText };

    return (
      <List.Item
        key={topic.topic_id}
        title={topic.title}
        subtitle={topic.subtitle}
        icon={icon}
        accessories={[
          ...(topic.has_poll ? [{ tag: { value: "Poll", color: Color.Purple } }] : []),
          { text: `${formatCount(topic.replies)} replies`, tooltip: `${formatCount(topic.views)} views` },
          ...(topic.last_post_date ? [{ text: formatDisplayDate(topic.last_post_date) }] : []),
        ]}
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Topic">
              <Action.Push
                title="Open Topic"
                icon={Icon.Book}
                target={<TopicReaderView topicId={topic.topic_id} initialTitle={topic.title} />}
              />
              <Action.OpenInBrowser title="Open Topic in Browser" url={topic.url} />
              {topic.pages_count && topic.pages_count > 1 && (
                <Action.Push
                  title="Open Last Page"
                  icon={Icon.Forward}
                  shortcut={modShortcut(["shift"], "e")}
                  target={
                    <TopicReaderView
                      topicId={topic.topic_id}
                      initialTitle={topic.title}
                      initialPage={topic.pages_count}
                    />
                  }
                />
              )}
              {topic.author_id && (
                <Action.Push
                  title="Inspect Author Profile"
                  icon={Icon.Person}
                  shortcut={modShortcut(["shift"], "u")}
                  target={<UserProfileView userId={topic.author_id} initialUsername={topic.author} />}
                />
              )}
              <Action.CopyToClipboard
                title="Copy Topic URL"
                content={topic.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel.Section>

            <ActionPanel.Section title="Forum Pages">
              {page < totalPages && (
                <Action
                  title="Next Page"
                  icon={Icon.ArrowRight}
                  shortcut={modShortcut(["shift"], "arrowRight")}
                  onAction={() => setPage((p) => Math.min(totalPages, p + 1))}
                />
              )}
              {page > 1 && (
                <Action
                  title="Previous Page"
                  icon={Icon.ArrowLeft}
                  shortcut={modShortcut(["shift"], "arrowLeft")}
                  onAction={() => setPage((p) => Math.max(1, p - 1))}
                />
              )}
              {totalPages > 1 && (
                <Action.Push
                  title="Jump to Page"
                  icon={Icon.ArrowRightCircle}
                  shortcut={modShortcut(["shift"], "g")}
                  target={<JumpToPageForm currentPage={page} totalPages={totalPages} onJump={setPage} />}
                />
              )}
              <Action
                title="Add Forum to Favorites"
                icon={Icon.Bookmark}
                shortcut={modShortcut(["shift"], "f")}
                onAction={handleAddForumFavorite}
              />
            </ActionPanel.Section>

            <ExtensionActionSection onRefresh={revalidate} webUrl={forumUrl} />
          </ActionPanel>
        }
      />
    );
  }

  const isEmpty = !effectiveLoading && subforums.length === 0 && topics.length === 0;

  return (
    <List
      isLoading={effectiveLoading}
      navigationTitle={`${title} (${page}/${totalPages})`}
      searchBarPlaceholder="Filter topics on this page..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Sort Topics"
          value={sortKey}
          onChange={(val) => {
            setSortKey(val as ForumSortOption);
            setPage(1);
          }}
        >
          <List.Dropdown.Item title="Sort: Last Post" value="last_post" />
          <List.Dropdown.Item title="Sort: Most Replies" value="posts" />
          <List.Dropdown.Item title="Sort: Most Views" value="views" />
          <List.Dropdown.Item title="Sort: Newest Topics" value="start_date" />
          <List.Dropdown.Item title="Sort: Alphabetical" value="title" />
        </List.Dropdown>
      }
    >
      {activeError && !pageData ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!getErrorDescription(activeError).needsAuth}
                promoteAuthSetup={getErrorDescription(activeError).needsAuth}
                webUrl={forumUrl}
              />
            </ActionPanel>
          }
        />
      ) : isEmpty ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Topics Found"
          description="This forum currently has no visible topics on this page."
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh webUrl={forumUrl} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {subforums.length > 0 && (
            <List.Section
              title="Subforums"
              subtitle={`${subforums.length} subforum${subforums.length === 1 ? "" : "s"}`}
            >
              {subforums.map((sf) => (
                <List.Item
                  key={`sf-${sf.id}`}
                  title={sf.name}
                  subtitle={sf.description}
                  icon={{ source: Icon.Folder, tintColor: Color.Blue }}
                  accessories={
                    sf.topics_count !== undefined ? [{ text: `${formatCount(sf.topics_count)} topics` }] : undefined
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Subforum">
                        <Action.Push
                          title="Open Subforum"
                          icon={Icon.Folder}
                          target={<ForumTopicsView forumId={sf.id} initialTitle={sf.name} />}
                        />
                        <Action.OpenInBrowser title="Open Subforum in Browser" url={sf.url} />
                        <Action.CopyToClipboard
                          title="Copy Subforum URL"
                          content={sf.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <ExtensionActionSection onRefresh={revalidate} webUrl={sf.url} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {pinnedTopics.length > 0 && (
            <List.Section title="Pinned & Announcements" subtitle={`${pinnedTopics.length}`}>
              {pinnedTopics.map(renderTopicItem)}
            </List.Section>
          )}

          {regularTopics.length > 0 && (
            <List.Section title="Topics" subtitle={`Page ${page} of ${totalPages} · ${regularTopics.length} topics`}>
              {regularTopics.map(renderTopicItem)}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
