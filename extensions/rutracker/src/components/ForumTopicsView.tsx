import { useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatCount, formatShortDate, getStatusBadge, modShortcut } from "../lib/format";
import { getForumTopicsPage } from "../lib/service";
import type { ExtensionPreferences, ForumSubforumSummary, ForumTopicItem, ViewForumSortField } from "../lib/types";
import { useSessionVersion } from "../lib/use-session-version";
import {
  ErrorEmptyView,
  RuTrackerCommonSection,
  handleAddBookmarkAction,
  handleDownloadTorrentAction,
} from "./CommonActions";
import { FileListView } from "./FileListView";
import { TopicDetailView } from "./TopicDetailView";

interface ForumTopicsViewProps {
  forumId: number;
  forumName: string;
}

const SORT_LABELS: Record<ViewForumSortField, string> = {
  last_post: "Last Post",
  created: "Created Date",
  title: "Topic Title",
};

interface ForumPageMeta {
  key: string;
  title: string;
  subforums: ForumSubforumSummary[];
  totalPages: number;
}

/** Pushed view showing subforums and paginated topics inside a RuTracker forum (`viewforum.php`). */
export function ForumTopicsView({ forumId, forumName }: ForumTopicsViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const sessionVersion = useSessionVersion();
  const [sort, setSort] = useState<ViewForumSortField>("last_post");
  const [metaState, setMetaState] = useState<ForumPageMeta | null>(null);
  const currentKey = `${forumId}:${sort}:${sessionVersion}`;
  const activeFetchKeyRef = useRef(currentKey);
  const [errorState, setErrorState] = useState<{ key: string; error: Error } | null>(null);

  const {
    data,
    error: baseError,
    isLoading,
    pagination,
    revalidate,
  } = usePromise(
    (fid: number, sortField: ViewForumSortField, sv: number) => async (options: { page: number }) => {
      const key = `${fid}:${sortField}:${sv}`;
      activeFetchKeyRef.current = key;
      const prefs = getPreferenceValues<ExtensionPreferences>();
      const pageNum = options.page + 1;
      const result = await getForumTopicsPage(prefs, {
        forumId: fid,
        page: pageNum,
        sort: sortField,
        signal: abortable.current?.signal,
      });

      if (pageNum === 1) {
        setMetaState({
          key,
          title: result.title,
          subforums: result.subforums ?? [],
          totalPages: result.total_pages,
        });
      }

      return {
        data: result.topics,
        hasMore: result.has_next,
      };
    },
    [forumId, sort, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Forum Topics" },
      onData: () => {
        setErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (baseError) {
      setErrorState({ key: activeFetchKeyRef.current, error: baseError });
    }
  }, [baseError]);

  const scopedError = errorState?.key === currentKey ? errorState.error : undefined;

  const pageMeta = metaState?.key === currentKey ? metaState : null;
  const subforums = pageMeta?.subforums ?? [];

  const uniqueTopics = useMemo(() => {
    const seen = new Set<number>();
    const out: ForumTopicItem[] = [];
    for (const topic of data ?? []) {
      if (seen.has(topic.topic_id)) continue;
      seen.add(topic.topic_id);
      out.push(topic);
    }
    return out;
  }, [data]);

  const pinnedTopics = useMemo(() => uniqueTopics.filter((t) => t.section !== "regular"), [uniqueTopics]);
  const regularTopics = useMemo(() => uniqueTopics.filter((t) => t.section === "regular"), [uniqueTopics]);

  const displayTitle = pageMeta?.title || forumName;
  const navTitle = displayTitle.length > 52 ? `${displayTitle.slice(0, 51)}…` : displayTitle;
  const hasAnyItems = subforums.length > 0 || uniqueTopics.length > 0;

  function renderTopicItem(topic: ForumTopicItem) {
    const badge = getStatusBadge({
      code: topic.status_code,
      symbol: topic.status_symbol,
      status: topic.status,
    });
    const accessories: List.Item.Accessory[] = [];
    if (topic.size_human) {
      accessories.push({ tag: { value: topic.size_human, color: Color.SecondaryText } });
    }
    if (topic.seeders !== undefined) {
      accessories.push({
        tag: { value: `S ${formatCount(topic.seeders)}`, color: topic.seeders > 0 ? Color.Green : Color.SecondaryText },
        tooltip: `Seeders: ${topic.seeders}${topic.leechers !== undefined ? ` / Leechers: ${topic.leechers}` : ""}`,
      });
    }
    if (topic.leechers !== undefined && topic.leechers > 0) {
      accessories.push({ tag: { value: `L ${formatCount(topic.leechers)}`, color: Color.Orange } });
    }
    if (badge) {
      accessories.push({
        icon: { source: badge.icon, tintColor: badge.color },
        tooltip: badge.label,
      });
    } else if (topic.last_post_at) {
      accessories.push({ text: formatShortDate(topic.last_post_at) });
    }

    return (
      <List.Item
        key={topic.topic_id}
        icon={
          topic.is_locked ? Icon.Lock : topic.is_unread ? { source: Icon.Dot, tintColor: Color.Blue } : Icon.Document
        }
        title={topic.title}
        subtitle={topic.author}
        keywords={[String(topic.topic_id), topic.author ?? ""]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Topic">
              <Action.Push
                title="Inspect Topic"
                icon={Icon.Eye}
                target={<TopicDetailView topicRef={topic.topic_id} titleHint={topic.title} />}
              />
              <Action.Push
                title="View File List"
                icon={Icon.List}
                target={<FileListView topicId={topic.topic_id} topicTitle={topic.title} topicUrl={topic.url} />}
              />
              <Action.OpenInBrowser
                title="Open Topic in Browser"
                url={topic.url}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <Action
                title="Download Torrent File"
                icon={Icon.Download}
                shortcut={modShortcut(["shift"], "d")}
                onAction={() => void handleDownloadTorrentAction(topic.topic_id)}
              />
              <Action
                title="Add Bookmark"
                icon={Icon.Bookmark}
                shortcut={modShortcut(["shift"], "b")}
                onAction={() => void handleAddBookmarkAction(topic.topic_id, forumId)}
              />
              <Action.CopyToClipboard
                title="Copy Topic URL"
                content={topic.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel.Section>
            <RuTrackerCommonSection onRefresh={revalidate} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      filtering={true}
      pagination={pagination}
      navigationTitle={navTitle}
      searchBarPlaceholder="Filter topics in this forum..."
      searchBarAccessory={
        <List.Dropdown tooltip="Sort Forum Topics" value={sort} onChange={(val) => setSort(val as ViewForumSortField)}>
          {(Object.entries(SORT_LABELS) as Array<[ViewForumSortField, string]>).map(([val, label]) => (
            <List.Dropdown.Item key={val} title={`Sort: ${label}`} value={val} />
          ))}
        </List.Dropdown>
      }
    >
      {scopedError && !hasAnyItems ? (
        <ErrorEmptyView error={scopedError} onRefresh={revalidate} />
      ) : !isLoading && !hasAnyItems ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Topics Found"
          description="This forum has no visible topics on the current page."
          actions={
            <ActionPanel>
              <RuTrackerCommonSection onRefresh={revalidate} primaryRefresh={true} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {subforums.length > 0 && (
            <List.Section title="Subforums" subtitle={`${subforums.length} subforums`}>
              {subforums.map((sf) => (
                <List.Item
                  key={`sf-${sf.forum_id}`}
                  icon={{ source: Icon.Folder, tintColor: Color.Blue }}
                  title={sf.name}
                  subtitle={sf.last_topic_title}
                  accessories={[
                    ...(sf.topics_count !== undefined
                      ? [{ tag: { value: `${formatCount(sf.topics_count)} topics`, color: Color.SecondaryText } }]
                      : []),
                  ]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Subforum">
                        <Action.Push
                          title="Open Subforum"
                          icon={Icon.Folder}
                          target={<ForumTopicsView forumId={sf.forum_id} forumName={sf.name} />}
                        />
                        <Action.OpenInBrowser title="Open Subforum in Browser" url={sf.url} />
                        <Action.CopyToClipboard
                          title="Copy Subforum URL"
                          content={sf.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <RuTrackerCommonSection onRefresh={revalidate} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
          {pinnedTopics.length > 0 && (
            <List.Section title="Pinned & Announcements" subtitle={`${pinnedTopics.length} topics`}>
              {pinnedTopics.map(renderTopicItem)}
            </List.Section>
          )}
          {regularTopics.length > 0 && (
            <List.Section
              title="Topics"
              subtitle={`${regularTopics.length} loaded · Sorted by ${SORT_LABELS[sort]}${
                pageMeta && pageMeta.totalPages > 1 ? ` · ${pageMeta.totalPages} pages` : ""
              }`}
            >
              {regularTopics.map(renderTopicItem)}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
