import { useRef } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { getErrorPresentation } from "../lib/errors";
import {
  buildMarkdownTable,
  escapeMarkdownText,
  formatCount,
  formatShortDate,
  getStatusBadge,
  modShortcut,
} from "../lib/format";
import { inspectTopic, mutateBookmark } from "../lib/service";
import type { ExtensionPreferences, TopicPageResult } from "../lib/types";
import { useSessionVersion } from "../lib/use-session-version";
import { RuTrackerCommonSection, handleAddBookmarkAction, handleDownloadTorrentAction } from "./CommonActions";
import { FileListView } from "./FileListView";
import { TopicPostsView } from "./TopicPostsView";

interface TopicDetailViewProps {
  topicRef: string | number;
  titleHint?: string;
  /** Set true ONLY when rendered as the top-level view of a root command (omits `navigationTitle`). */
  isRoot?: boolean;
  isBookmarked?: boolean;
  onBookmarkChanged?: () => void;
}

function buildTopicMarkdown(data: TopicPageResult): string {
  const sections: string[] = [`# ${escapeMarkdownText(data.title)}`];

  if (data.fallback_notice) {
    sections.push(`> **Public API Fallback:** ${escapeMarkdownText(data.fallback_notice)}`);
  }

  const opPost = data.posts.find((p) => p.is_op) ?? data.posts[0];
  if (opPost?.text) {
    sections.push(opPost.text);
  } else if (data.data_source === "api_fallback") {
    sections.push(
      "_Full topic description and comments require live forum access. Use **Manage Session Cookies** to update your cookies or **Open Topic in Browser** to view the full page._",
    );
  } else if (data.forum_message) {
    sections.push(`> ${escapeMarkdownText(data.forum_message)}`);
  }

  if (data.poll && data.poll.options.length > 0) {
    const pollTable = buildMarkdownTable(
      ["Option", "Votes", "Share"],
      data.poll.options.map((opt) => [
        escapeMarkdownText(opt.text),
        formatCount(opt.votes),
        `${opt.percent.toFixed(1)}%`,
      ]),
    );
    sections.push(
      `## Poll: ${escapeMarkdownText(data.poll.title)} (${formatCount(data.poll.total_votes)} votes)\n\n${pollTable}`,
    );
  }

  const replies = data.posts.filter((p) => !p.is_op).slice(0, 3);
  if (replies.length > 0) {
    const replyBlocks = replies.map((reply) => {
      const header = `### #${reply.post_number ?? reply.post_id} · ${escapeMarkdownText(reply.author)}${
        reply.date ? ` (${formatShortDate(reply.date)})` : ""
      }`;
      const snippet = reply.text.length > 600 ? `${reply.text.slice(0, 600).trimEnd()}…` : reply.text;
      return `${header}\n\n${snippet || "_Empty post._"}`;
    });
    const moreCount = Math.max(0, data.posts.length - 1 - replies.length);
    const footer =
      moreCount > 0 || data.total_pages > 1
        ? `\n\n_Use **View Posts & Comments** to read all replies across ${data.total_pages} page(s)._`
        : "";
    sections.push(`## Recent Comments\n\n${replyBlocks.join("\n\n---\n\n")}${footer}`);
  }

  return sections.join("\n\n");
}

/** Displays RuTracker topic description, metadata, magnet link, file list push, and .torrent download. */
export function TopicDetailView({
  topicRef,
  titleHint,
  isRoot = false,
  isBookmarked = false,
  onBookmarkChanged,
}: TopicDetailViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const sessionVersion = useSessionVersion();

  const { data, error, isLoading, revalidate } = usePromise(
    async (ref: string | number, _sv: number) => {
      void _sv;
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return inspectTopic(prefs, {
        topicRef: ref,
        page: 1,
        signal: abortable.current?.signal,
      });
    },
    [topicRef, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Topic" },
    },
  );

  async function handleRemoveBookmark() {
    if (!data) return;
    const confirmed = await confirmAlert({
      title: "Remove Bookmark?",
      message: `Remove "${data.title}" from your RuTracker bookmarks?`,
      primaryAction: {
        title: "Remove Bookmark",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Removing Bookmark",
      message: `Topic #${data.topic_id}...`,
    });
    try {
      const prefs = getPreferenceValues<ExtensionPreferences>();
      await mutateBookmark(prefs, "remove", data.topic_id, data.forum_id);
      toast.style = Toast.Style.Success;
      toast.title = "Bookmark Removed";
      toast.message = `Removed topic #${data.topic_id} from bookmarks.`;
      onBookmarkChanged?.();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Remove Bookmark" });
    }
  }

  let markdown: string;
  const errPresentation = error && !data ? getErrorPresentation(error) : null;

  if (errPresentation) {
    markdown = `# ${escapeMarkdownText(errPresentation.title)}\n\n${escapeMarkdownText(errPresentation.message)}`;
  } else if (data) {
    markdown = buildTopicMarkdown(data);
  } else {
    markdown = titleHint
      ? `# ${escapeMarkdownText(titleHint)}\n\n_Loading topic from RuTracker..._`
      : "_Loading topic from RuTracker..._";
  }

  const torrent = data?.torrent;
  const statusBadge = torrent
    ? getStatusBadge({
        code: torrent.tor_status_code,
        symbol: torrent.tor_status_symbol,
        status: torrent.tor_status,
      })
    : undefined;
  const forumName = torrent?.forum_name ?? data?.breadcrumbs[data.breadcrumbs.length - 1]?.title;
  const navTitle = !isRoot ? (data?.title ?? titleHint ?? `Topic #${topicRef}`).slice(0, 56) : undefined;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navTitle}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            {statusBadge && (
              <Detail.Metadata.TagList title="Status">
                <Detail.Metadata.TagList.Item text={statusBadge.label} color={statusBadge.color} />
                {data.is_locked && <Detail.Metadata.TagList.Item text="Locked" color={Color.SecondaryText} />}
              </Detail.Metadata.TagList>
            )}
            {torrent?.size_human && <Detail.Metadata.Label title="Size" text={torrent.size_human} />}
            {(torrent?.seeders !== undefined || torrent?.leechers !== undefined) && (
              <Detail.Metadata.TagList title="Peers">
                {torrent.seeders !== undefined && (
                  <Detail.Metadata.TagList.Item
                    text={`Seeders: ${formatCount(torrent.seeders)}`}
                    color={torrent.seeders > 0 ? Color.Green : Color.SecondaryText}
                  />
                )}
                {torrent.leechers !== undefined && (
                  <Detail.Metadata.TagList.Item
                    text={`Leechers: ${formatCount(torrent.leechers)}`}
                    color={torrent.leechers > 0 ? Color.Orange : Color.SecondaryText}
                  />
                )}
              </Detail.Metadata.TagList>
            )}
            {torrent?.downloads !== undefined && (
              <Detail.Metadata.Label title="Downloads" text={formatCount(torrent.downloads)} />
            )}
            {forumName && <Detail.Metadata.Label title="Forum" text={forumName} />}
            {torrent?.author && <Detail.Metadata.Label title="Author" text={torrent.author} />}
            {torrent?.registered_at && (
              <Detail.Metadata.Label title="Registered" text={formatShortDate(torrent.registered_at)} />
            )}
            {torrent?.info_hash && <Detail.Metadata.Label title="Infohash" text={torrent.info_hash} />}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Topic ID" text={String(data.topic_id)} />
            <Detail.Metadata.Label
              title="Pages"
              text={`${data.page} of ${data.total_pages} (${data.posts.length} posts on page)`}
            />
            <Detail.Metadata.Label
              title="Source"
              text={data.data_source === "live" ? "Live Forum" : "Public API Fallback"}
            />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {data && (
            <>
              <ActionPanel.Section title="Inspect">
                <Action.Push
                  title="View File List"
                  icon={Icon.List}
                  target={<FileListView topicId={data.topic_id} topicTitle={data.title} topicUrl={data.url} />}
                />
                <Action.OpenInBrowser title="Open Topic in Browser" url={data.url} />
                {data.posts.length > 0 && (
                  <Action.Push
                    title="View Posts & Comments"
                    icon={Icon.Bubble}
                    shortcut={modShortcut(["shift"], "t")}
                    target={<TopicPostsView topicId={data.topic_id} topicTitle={data.title} />}
                  />
                )}
              </ActionPanel.Section>
              <ActionPanel.Section title="Torrent">
                {torrent?.magnet && (
                  <Action.CopyToClipboard
                    title="Copy Magnet Link"
                    icon={Icon.Link}
                    content={torrent.magnet}
                    shortcut={modShortcut(["shift"], "m")}
                  />
                )}
                <Action
                  title="Download Torrent File"
                  icon={Icon.Download}
                  shortcut={modShortcut(["shift"], "d")}
                  onAction={() => void handleDownloadTorrentAction(data.topic_id)}
                />
                <Action.CopyToClipboard
                  title="Copy Topic URL"
                  content={data.url}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {torrent?.info_hash && (
                  <Action.CopyToClipboard
                    title="Copy Infohash"
                    content={torrent.info_hash}
                    shortcut={modShortcut(["shift"], "h")}
                  />
                )}
              </ActionPanel.Section>
              <ActionPanel.Section title="Bookmarks">
                <Action
                  title="Add Bookmark"
                  icon={Icon.Bookmark}
                  shortcut={modShortcut(["shift"], "b")}
                  onAction={() => void handleAddBookmarkAction(data.topic_id, data.forum_id)}
                />
              </ActionPanel.Section>
            </>
          )}
          <RuTrackerCommonSection
            onRefresh={revalidate}
            promoteCookies={Boolean(errPresentation?.needsCookies)}
            promotePreferences={Boolean(
              errPresentation && !errPresentation.needsCookies && errPresentation.needsPreferences,
            )}
            primaryRefresh={!data && !errPresentation?.needsCookies && !errPresentation?.needsPreferences}
          />
          {data && isBookmarked && (
            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Remove Bookmark"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => void handleRemoveBookmark()}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
