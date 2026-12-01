import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  SessionUtilitySection,
  buildCommentMarkdown,
  buildPostPreviewMarkdown,
  openAccountSessionCommand,
} from "./components/CommonActions";
import { PostThreadView } from "./components/PostThreadView";
import { ReplyCommentForm } from "./components/ReplyCommentForm";
import { SubredditFeedView } from "./components/SubredditFeedView";
import { SubredditInfoView } from "./components/SubredditInfoView";
import { UserProfileView } from "./components/UserProfileView";
import { getRedditClient } from "./lib/client";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  formatShortDate,
  getErrorMessage,
  modShortcut,
  sanitizeUserMarkdown,
  truncateLine,
} from "./lib/format";
import { subscribeSessionChanges } from "./lib/session-store";
import type { InboxTab, RedditActivityItem, RedditMessage, RedditSubreddit } from "./lib/types";

type HubSection = "inbox" | "unread" | "comments" | "messages" | "saved" | "upvoted" | "subscriptions";

const HUB_TABS: Array<{ title: string; value: HubSection; icon: Icon }> = [
  { title: "Inbox (All)", value: "inbox", icon: Icon.Tray },
  { title: "Unread", value: "unread", icon: Icon.Envelope },
  { title: "Comment Replies", value: "comments", icon: Icon.SpeechBubble },
  { title: "Direct Messages", value: "messages", icon: Icon.Message },
  { title: "Saved Items", value: "saved", icon: Icon.Bookmark },
  { title: "Upvoted Items", value: "upvoted", icon: Icon.ArrowUp },
  { title: "Subscribed Subreddits", value: "subscriptions", icon: Icon.Star },
];

function isInboxSection(tab: HubSection): tab is InboxTab {
  return tab === "inbox" || tab === "unread" || tab === "comments" || tab === "messages";
}

function buildMessageMarkdown(msg: RedditMessage): string {
  const heading = msg.subject || (msg.wasComment ? "Comment Reply" : "Direct Message");
  const blocks: string[] = [`## ${escapeMarkdownText(heading)}`];
  if (msg.linkTitle) {
    blocks.push(`**Thread:** ${escapeMarkdownText(msg.linkTitle)}`);
  }
  blocks.push(sanitizeUserMarkdown(msg.body || "*[no message body]*"));
  return blocks.join("\n\n");
}

function MessageDetailView({ msg }: { msg: RedditMessage }) {
  const url = msg.context || "https://www.reddit.com/message/inbox/";
  return (
    <Detail
      navigationTitle={truncateLine(msg.subject || (msg.author ? `From u/${msg.author}` : "Reddit Message"), 44)}
      markdown={buildMessageMarkdown(msg)}
      metadata={
        <Detail.Metadata>
          {msg.author ? <Detail.Metadata.Label title="From" text={`u/${msg.author}`} /> : null}
          {msg.subreddit ? <Detail.Metadata.Label title="Subreddit" text={`r/${msg.subreddit}`} /> : null}
          <Detail.Metadata.Label title="Status" text={msg.unread ? "Unread" : "Read"} />
          {msg.createdAt ? <Detail.Metadata.Label title="Received" text={formatShortDate(msg.createdAt)} /> : null}
          <Detail.Metadata.Link title="Open on Reddit" target={url} text="Open in Browser" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Browser" url={url} />
          <Action.CopyToClipboard title="Copy Message Body" content={msg.body} concealed={!msg.wasComment} />
        </ActionPanel>
      }
    />
  );
}

export default function MyInboxCommand() {
  const [section, setSection] = useState<HubSection>("inbox");
  const [showDetail, setShowDetail] = useState(true);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [readOverrides, setReadOverrides] = useState<Record<string, boolean>>({});
  const [removedFullnames, setRemovedFullnames] = useState<Set<string>>(() => new Set());

  const authAbortable = useRef<AbortController | undefined>(undefined);
  const inboxAbortable = useRef<AbortController | undefined>(undefined);
  const activityAbortable = useRef<AbortController | undefined>(undefined);
  const subsAbortable = useRef<AbortController | undefined>(undefined);

  useEffect(() => subscribeSessionChanges(() => setSessionEpoch((prev) => prev + 1)), []);

  const { data: authState, isLoading: isAuthLoading } = usePromise(
    async (_epoch: number) => {
      void _epoch;
      const client = getRedditClient();
      await client.syncSession(authAbortable.current?.signal);
      return {
        authenticated: client.hasAuthenticatedCredentials(),
        username: client.getCachedUsername(),
      };
    },
    [sessionEpoch],
    {
      abortable: authAbortable,
      onError: () => {},
    },
  );

  const authenticated = Boolean(authState?.authenticated);

  const inboxKey = `${section}:${sessionEpoch}`;
  const activeInboxKeyRef = useRef(inboxKey);
  const [inboxErrorState, setInboxErrorState] = useState<{ key: string; error: Error } | null>(null);

  const activityKey = `${section}:${sessionEpoch}`;
  const activeActivityKeyRef = useRef(activityKey);
  const [activityErrorState, setActivityErrorState] = useState<{ key: string; error: Error } | null>(null);

  const subsKey = `subscriptions:${sessionEpoch}`;
  const activeSubsKeyRef = useRef(subsKey);
  const [subsErrorState, setSubsErrorState] = useState<{ key: string; error: Error } | null>(null);

  // 1. Inbox / Unread / Comments / Direct Messages
  const {
    data: inboxItems,
    isLoading: isInboxLoading,
    error: baseInboxError,
    pagination: inboxPagination,
    revalidate: revalidateInbox,
  } = usePromise(
    (tabArg: HubSection, epochArg: number) => async (options: { cursor?: string }) => {
      activeInboxKeyRef.current = `${tabArg}:${epochArg}`;
      if (!isInboxSection(tabArg)) return { data: [] as RedditMessage[], hasMore: false };
      const page = await getRedditClient().getInbox({
        where: tabArg,
        limit: 25,
        after: options.cursor,
        signal: inboxAbortable.current?.signal,
      });
      return { data: page.items, hasMore: page.hasMore, cursor: page.after };
    },
    [section, sessionEpoch],
    {
      abortable: inboxAbortable,
      execute: authenticated && isInboxSection(section),
      failureToastOptions: { title: "Failed to load Reddit inbox" },
      onData: () => {
        setInboxErrorState(null);
      },
    },
  );

  // 2. Saved / Upvoted
  const {
    data: activityItems,
    isLoading: isActivityLoading,
    error: baseActivityError,
    pagination: activityPagination,
    revalidate: revalidateActivity,
  } = usePromise(
    (tabArg: HubSection, epochArg: number) => async (options: { cursor?: string }) => {
      activeActivityKeyRef.current = `${tabArg}:${epochArg}`;
      if (tabArg !== "saved" && tabArg !== "upvoted") return { data: [] as RedditActivityItem[], hasMore: false };
      const page = await getRedditClient().getUserActivity({
        tab: tabArg,
        limit: 25,
        after: options.cursor,
        signal: activityAbortable.current?.signal,
      });
      return { data: page.items, hasMore: page.hasMore, cursor: page.after };
    },
    [section, sessionEpoch],
    {
      abortable: activityAbortable,
      execute: authenticated && (section === "saved" || section === "upvoted"),
      failureToastOptions: { title: `Failed to load ${section} items` },
      onData: () => {
        setActivityErrorState(null);
      },
    },
  );

  // 3. Subscriptions
  const {
    data: subItems,
    isLoading: isSubsLoading,
    error: baseSubsError,
    pagination: subsPagination,
    revalidate: revalidateSubs,
  } = usePromise(
    (epochArg: number) => async (options: { cursor?: string }) => {
      activeSubsKeyRef.current = `subscriptions:${epochArg}`;
      const page = await getRedditClient().getSubscriptions({
        limit: 50,
        after: options.cursor,
        signal: subsAbortable.current?.signal,
      });
      return { data: page.items, hasMore: page.hasMore, cursor: page.after };
    },
    [sessionEpoch],
    {
      abortable: subsAbortable,
      execute: authenticated && section === "subscriptions",
      failureToastOptions: { title: "Failed to load subscriptions" },
      onData: () => {
        setSubsErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (baseInboxError) {
      setInboxErrorState({ key: activeInboxKeyRef.current, error: baseInboxError });
    }
  }, [baseInboxError]);

  useEffect(() => {
    if (baseActivityError) {
      setActivityErrorState({ key: activeActivityKeyRef.current, error: baseActivityError });
    }
  }, [baseActivityError]);

  useEffect(() => {
    if (baseSubsError) {
      setSubsErrorState({ key: activeSubsKeyRef.current, error: baseSubsError });
    }
  }, [baseSubsError]);

  const inboxError = inboxErrorState?.key === inboxKey ? inboxErrorState.error : undefined;
  const activityError = activityErrorState?.key === activityKey ? activityErrorState.error : undefined;
  const subsError = subsErrorState?.key === subsKey ? subsErrorState.error : undefined;

  const visibleMessages: RedditMessage[] = isInboxSection(section) ? (inboxItems ?? []) : [];
  const visibleActivity: RedditActivityItem[] =
    section === "saved" || section === "upvoted"
      ? (activityItems ?? []).filter((item) => {
          const fn = item.post?.fullname ?? item.comment?.fullname ?? "";
          return !removedFullnames.has(fn);
        })
      : [];
  const visibleSubs: RedditSubreddit[] =
    section === "subscriptions" ? (subItems ?? []).filter((s) => !removedFullnames.has(s.name.toLowerCase())) : [];

  const isLoading =
    isAuthLoading ||
    (authenticated &&
      (isInboxSection(section) ? isInboxLoading : section === "subscriptions" ? isSubsLoading : isActivityLoading));
  const activeError = isInboxSection(section) ? inboxError : section === "subscriptions" ? subsError : activityError;
  const activePagination = isInboxSection(section)
    ? inboxPagination
    : section === "subscriptions"
      ? subsPagination
      : activityPagination;
  const hasItems = visibleMessages.length > 0 || visibleActivity.length > 0 || visibleSubs.length > 0;

  function handleRefresh() {
    setReadOverrides({});
    setRemovedFullnames(new Set());
    if (isInboxSection(section)) void revalidateInbox();
    else if (section === "subscriptions") void revalidateSubs();
    else void revalidateActivity();
  }

  function isMessageUnread(msg: RedditMessage): boolean {
    return msg.fullname in readOverrides ? !readOverrides[msg.fullname] : msg.unread;
  }

  async function handleToggleRead(msg: RedditMessage) {
    const currentlyUnread = isMessageUnread(msg);
    const markAsRead = currentlyUnread;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: markAsRead ? "Marking as read..." : "Marking as unread...",
    });
    try {
      await getRedditClient().markMessageRead(msg, markAsRead);
      setReadOverrides((prev) => ({ ...prev, [msg.fullname]: markAsRead }));
      toast.style = Toast.Style.Success;
      toast.title = markAsRead ? "Marked as read" : "Marked as unread";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to update message status" });
    }
  }

  async function handleMarkAllRead() {
    const confirmed = await confirmAlert({
      title: "Mark All Inbox Items as Read?",
      message: "All unread Reddit messages and notifications will be marked as read.",
      primaryAction: { title: "Mark All Read", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: "Marking all as read..." });
    try {
      await getRedditClient().markAllInboxRead();
      toast.style = Toast.Style.Success;
      toast.title = "All inbox items marked as read";
      handleRefresh();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to mark all as read" });
    }
  }

  async function handleUnsave(fullname: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Removing from Saved..." });
    try {
      await getRedditClient().setSaved(fullname, false);
      setRemovedFullnames((prev) => new Set(prev).add(fullname));
      toast.style = Toast.Style.Success;
      toast.title = "Removed from Saved";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to unsave item" });
    }
  }

  async function handleRemoveUpvote(fullname: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Removing upvote..." });
    try {
      await getRedditClient().vote(fullname, 0);
      setRemovedFullnames((prev) => new Set(prev).add(fullname));
      toast.style = Toast.Style.Success;
      toast.title = "Upvote removed";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to remove upvote" });
    }
  }

  async function handleUnsubscribe(sub: RedditSubreddit) {
    const confirmed = await confirmAlert({
      title: `Unsubscribe from ${sub.prefixed}?`,
      message: "Posts from this subreddit will no longer appear in your Home feed.",
      primaryAction: { title: "Unsubscribe", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: `Unsubscribing from ${sub.prefixed}...` });
    try {
      await getRedditClient().setSubscribed(sub.name, false);
      setRemovedFullnames((prev) => new Set(prev).add(sub.name.toLowerCase()));
      toast.style = Toast.Style.Success;
      toast.title = `Unsubscribed from ${sub.prefixed}`;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to unsubscribe" });
    }
  }

  const currentTabTitle = HUB_TABS.find((t) => t.value === section)?.title ?? "Inbox";

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={authenticated && showDetail && hasItems}
      pagination={authenticated ? activePagination : undefined}
      searchBarPlaceholder={`Filter ${currentTabTitle.toLowerCase()}...`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Personal Hub Section"
          value={section}
          onChange={(val) => {
            setSection(val as HubSection);
            setRemovedFullnames(new Set());
          }}
        >
          {HUB_TABS.map((t) => (
            <List.Dropdown.Item key={t.value} title={t.title} value={t.value} icon={t.icon} />
          ))}
        </List.Dropdown>
      }
    >
      {!isAuthLoading && !authenticated ? (
        <List.EmptyView
          icon={Icon.PersonCircle}
          title="Sign In Required"
          description="Export Reddit session cookies from any desktop browser (Chrome, Edge, Safari, Firefox, Brave, Arc, Zen, etc.) and save them in Account & Session or Extension Preferences to access your Inbox, Saved items, Upvoted posts, and Subscriptions."
          actions={
            <ActionPanel>
              <Action title="Open Account & Session" icon={Icon.PersonCircle} onAction={openAccountSessionCommand} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : activeError && !hasItems ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={`Could Not Load ${currentTabTitle}`}
          description={getErrorMessage(activeError)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <Action title="Open Account & Session" icon={Icon.PersonCircle} onAction={openAccountSessionCommand} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : !isLoading && !hasItems ? (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={`No Items in ${currentTabTitle}`}
          description={
            section === "unread" ? "You are all caught up." : `Nothing to show under ${currentTabTitle} right now.`
          }
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <SessionUtilitySection />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {isInboxSection(section) ? (
            <List.Section title={currentTabTitle} subtitle={`${visibleMessages.length} items`}>
              {visibleMessages.map((msg, idx) => {
                const unread = isMessageUnread(msg);
                const openUrl = msg.context || "https://www.reddit.com/message/inbox/";
                const canOpenThread = Boolean(msg.context && /\/comments\//i.test(msg.context));
                const canReply = msg.source === "legacy" && msg.fullname.startsWith("t1_");

                return (
                  <List.Item
                    key={`${msg.source}-${msg.fullname}-${idx}`}
                    icon={
                      unread
                        ? { source: Icon.Dot, tintColor: Color.Orange }
                        : msg.wasComment
                          ? Icon.SpeechBubble
                          : Icon.Envelope
                    }
                    title={msg.subject || truncateLine(msg.body || "Notification", 72)}
                    subtitle={
                      msg.author
                        ? `u/${msg.author}${msg.subreddit ? ` · r/${msg.subreddit}` : ""}`
                        : msg.subreddit
                          ? `r/${msg.subreddit}`
                          : undefined
                    }
                    accessories={[
                      ...(unread ? [{ tag: { value: "Unread", color: Color.Orange } }] : []),
                      ...(msg.createdAt ? [{ text: formatRelativeTime(msg.createdAt) }] : []),
                    ]}
                    detail={
                      <List.Item.Detail
                        markdown={buildMessageMarkdown(msg)}
                        metadata={
                          <List.Item.Detail.Metadata>
                            {msg.author ? (
                              <List.Item.Detail.Metadata.Label title="From" text={`u/${msg.author}`} />
                            ) : null}
                            {msg.subreddit ? (
                              <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${msg.subreddit}`} />
                            ) : null}
                            <List.Item.Detail.Metadata.Label title="Status" text={unread ? "Unread" : "Read"} />
                            {msg.createdAt ? (
                              <List.Item.Detail.Metadata.Label title="Time" text={formatRelativeTime(msg.createdAt)} />
                            ) : null}
                            <List.Item.Detail.Metadata.Label
                              title="Stream"
                              text={msg.source === "bell" ? "Notification" : "Inbox"}
                            />
                          </List.Item.Detail.Metadata>
                        }
                      />
                    }
                    actions={
                      <ActionPanel>
                        {canOpenThread && msg.context ? (
                          <Action.Push
                            title="Open Thread"
                            icon={Icon.Book}
                            target={<PostThreadView postRef={msg.context} />}
                          />
                        ) : (
                          <Action.Push
                            title="Read Full Message"
                            icon={Icon.Document}
                            target={<MessageDetailView msg={msg} />}
                          />
                        )}
                        <Action.OpenInBrowser title="Open in Browser" url={openUrl} />

                        <ActionPanel.Section title="Navigate & Copy">
                          {msg.author ? (
                            <Action.Push
                              title="View Sender Profile"
                              icon={Icon.Person}
                              target={<UserProfileView username={msg.author} />}
                            />
                          ) : null}
                          <Action
                            title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                            icon={Icon.Sidebar}
                            shortcut={modShortcut(["shift"], "p")}
                            onAction={() => setShowDetail((prev) => !prev)}
                          />
                          <Action.CopyToClipboard
                            title="Copy Message Text"
                            content={msg.body}
                            concealed={!msg.wasComment}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>

                        <ActionPanel.Section title="Interact">
                          {canReply ? (
                            <Action.Push
                              title="Reply to Comment"
                              icon={Icon.SpeechBubble}
                              shortcut={modShortcut(["shift"], "r")}
                              target={
                                <ReplyCommentForm
                                  targetFullname={msg.fullname}
                                  targetLabel={msg.author ? `u/${msg.author}` : "Comment"}
                                  targetPreview={msg.body}
                                  onReplied={handleRefresh}
                                />
                              }
                            />
                          ) : null}
                          {unread || msg.source === "legacy" ? (
                            <Action
                              title={unread ? "Mark as Read" : "Mark as Unread"}
                              icon={unread ? Icon.CheckCircle : Icon.Circle}
                              shortcut={modShortcut(["shift"], "m")}
                              onAction={() => handleToggleRead(msg)}
                            />
                          ) : null}
                        </ActionPanel.Section>

                        <SessionUtilitySection onRefresh={handleRefresh} />

                        <ActionPanel.Section title="Danger Zone">
                          <Action
                            title="Mark All as Read"
                            icon={Icon.CheckList}
                            style={Action.Style.Destructive}
                            shortcut={modShortcut(["shift", "alt"], "m")}
                            onAction={handleMarkAllRead}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          ) : section === "saved" || section === "upvoted" ? (
            <List.Section title={currentTabTitle} subtitle={`${visibleActivity.length} items`}>
              {visibleActivity.map((item, idx) => {
                if (item.kind === "post" && item.post) {
                  const post = item.post;
                  return (
                    <List.Item
                      key={`act-post-${post.fullname}-${idx}`}
                      icon={Icon.Document}
                      title={post.title}
                      subtitle={`r/${post.subreddit}`}
                      accessories={[{ text: formatScore(post.score) }]}
                      detail={
                        <List.Item.Detail
                          markdown={buildPostPreviewMarkdown(post)}
                          metadata={
                            <List.Item.Detail.Metadata>
                              <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${post.subreddit}`} />
                              <List.Item.Detail.Metadata.Label title="Author" text={`u/${post.author}`} />
                              <List.Item.Detail.Metadata.Label title="Score" text={`${formatScore(post.score)} pts`} />
                              <List.Item.Detail.Metadata.Label title="Comments" text={String(post.numComments)} />
                              {post.createdAt ? (
                                <List.Item.Detail.Metadata.Label
                                  title="Posted"
                                  text={formatRelativeTime(post.createdAt)}
                                />
                              ) : null}
                            </List.Item.Detail.Metadata>
                          }
                        />
                      }
                      actions={
                        <ActionPanel>
                          <Action.Push
                            title="Read Post & Comments"
                            icon={Icon.Book}
                            target={<PostThreadView postRef={post.fullname} initialPost={post} />}
                          />
                          <Action.OpenInBrowser title="Open in Browser" url={post.permalink} />
                          <ActionPanel.Section title="Navigate & Copy">
                            <Action.Push
                              title="Browse Subreddit"
                              icon={Icon.List}
                              target={<SubredditFeedView pushedSubreddit={post.subreddit} />}
                            />
                            <Action
                              title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                              icon={Icon.Sidebar}
                              shortcut={modShortcut(["shift"], "p")}
                              onAction={() => setShowDetail((prev) => !prev)}
                            />
                            <Action.CopyToClipboard
                              title="Copy Post Link"
                              content={post.permalink}
                              shortcut={Keyboard.Shortcut.Common.Copy}
                            />
                          </ActionPanel.Section>
                          <ActionPanel.Section title="Interact">
                            {section === "saved" ? (
                              <Action
                                title="Unsave Item"
                                icon={Icon.Bookmark}
                                shortcut={modShortcut(["shift"], "s")}
                                onAction={() => handleUnsave(post.fullname)}
                              />
                            ) : (
                              <Action
                                title="Remove Upvote"
                                icon={Icon.ArrowUp}
                                shortcut={modShortcut(["shift"], "u")}
                                onAction={() => handleRemoveUpvote(post.fullname)}
                              />
                            )}
                          </ActionPanel.Section>
                          <SessionUtilitySection onRefresh={handleRefresh} />
                        </ActionPanel>
                      }
                    />
                  );
                }
                if (item.kind === "comment" && item.comment) {
                  const comment = item.comment;
                  const threadRef = comment.permalink || comment.linkId || "";
                  const openUrl = comment.permalink || "https://www.reddit.com/";
                  return (
                    <List.Item
                      key={`act-comment-${comment.fullname}-${idx}`}
                      icon={Icon.SpeechBubble}
                      title={truncateLine(comment.body || "(Empty comment)", 84)}
                      subtitle={comment.subreddit ? `r/${comment.subreddit}` : `u/${comment.author}`}
                      accessories={[{ text: formatScore(comment.score) }]}
                      detail={
                        <List.Item.Detail
                          markdown={buildCommentMarkdown(comment)}
                          metadata={
                            <List.Item.Detail.Metadata>
                              <List.Item.Detail.Metadata.Label title="Author" text={`u/${comment.author}`} />
                              {comment.subreddit ? (
                                <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${comment.subreddit}`} />
                              ) : null}
                              <List.Item.Detail.Metadata.Label
                                title="Score"
                                text={`${formatScore(comment.score)} pts`}
                              />
                              {comment.createdAt ? (
                                <List.Item.Detail.Metadata.Label
                                  title="Posted"
                                  text={formatRelativeTime(comment.createdAt)}
                                />
                              ) : null}
                            </List.Item.Detail.Metadata>
                          }
                        />
                      }
                      actions={
                        <ActionPanel>
                          {threadRef ? (
                            <Action.Push
                              title="Open Parent Thread"
                              icon={Icon.Book}
                              target={<PostThreadView postRef={threadRef} />}
                            />
                          ) : null}
                          <Action.OpenInBrowser title="Open Comment in Browser" url={openUrl} />
                          <Action.CopyToClipboard
                            title="Copy Comment Text"
                            content={comment.body}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                          <ActionPanel.Section title="Interact">
                            {section === "saved" ? (
                              <Action
                                title="Unsave Comment"
                                icon={Icon.Bookmark}
                                shortcut={modShortcut(["shift"], "s")}
                                onAction={() => handleUnsave(comment.fullname)}
                              />
                            ) : (
                              <Action
                                title="Remove Upvote"
                                icon={Icon.ArrowUp}
                                shortcut={modShortcut(["shift"], "u")}
                                onAction={() => handleRemoveUpvote(comment.fullname)}
                              />
                            )}
                          </ActionPanel.Section>
                          <SessionUtilitySection onRefresh={handleRefresh} />
                        </ActionPanel>
                      }
                    />
                  );
                }
                return null;
              })}
            </List.Section>
          ) : (
            <List.Section title="Subscribed Subreddits" subtitle={`${visibleSubs.length} communities`}>
              {visibleSubs.map((sub, idx) => (
                <List.Item
                  key={`mine-${sub.name.toLowerCase()}-${idx}`}
                  icon={sub.icon ? { source: sub.icon } : Icon.Star}
                  title={sub.prefixed}
                  subtitle={sub.title && sub.title.toLowerCase() !== sub.name.toLowerCase() ? sub.title : undefined}
                  accessories={[
                    ...(sub.nsfw ? [{ tag: { value: "NSFW", color: Color.Red } }] : []),
                    ...(sub.subscribers !== undefined ? [{ text: formatScore(sub.subscribers) }] : []),
                  ]}
                  detail={
                    <List.Item.Detail
                      markdown={
                        `## ${escapeMarkdownText(sub.prefixed)}\n\n` +
                        (sub.publicDescription ? `${sanitizeUserMarkdown(sub.publicDescription)}\n\n` : "") +
                        buildKeyValueTable(
                          [
                            [
                              "Subscribers",
                              sub.subscribers !== undefined ? sub.subscribers.toLocaleString("en-US") : "Unknown",
                            ],
                            ["Community Type", sub.subredditType || "public"],
                            ["NSFW / 18+", sub.nsfw ? "Yes" : "No"],
                          ],
                          "Property",
                          "Value",
                        )
                      }
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title={`Browse ${sub.prefixed}`}
                        icon={Icon.List}
                        target={<SubredditFeedView pushedSubreddit={sub.name} />}
                      />
                      <Action.OpenInBrowser title="Open Subreddit in Browser" url={sub.url} />
                      <ActionPanel.Section title="Community">
                        <Action.Push
                          title="Inspect Subreddit Info"
                          icon={Icon.Info}
                          target={<SubredditInfoView subreddit={sub.name} />}
                        />
                        <Action
                          title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "p")}
                          onAction={() => setShowDetail((prev) => !prev)}
                        />
                        <Action.CopyToClipboard
                          title="Copy Subreddit URL"
                          content={sub.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <SessionUtilitySection onRefresh={handleRefresh} />
                      <ActionPanel.Section title="Danger Zone">
                        <Action
                          title="Unsubscribe"
                          icon={Icon.MinusCircle}
                          style={Action.Style.Destructive}
                          shortcut={modShortcut(["shift"], "u")}
                          onAction={() => handleUnsubscribe(sub)}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
