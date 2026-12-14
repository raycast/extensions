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
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccountUtilitySection,
  CommentFullDetailView,
  PostFullDetailView,
  buildCommentMarkdown,
  buildPostPreviewMarkdown,
  openRedditAccountCommand,
} from "./components/CommonActions";
import { PostThreadView } from "./components/PostThreadView";
import { ReplyCommentForm } from "./components/ReplyCommentForm";
import { SubredditFeedView } from "./components/SubredditFeedView";
import { SubredditInfoView } from "./components/SubredditInfoView";
import { UserProfileView } from "./components/UserProfileView";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  getErrorMessage,
  modShortcut,
  sanitizeUserMarkdown,
  truncateLine,
} from "./oauth/format";
import { useScopedError } from "./oauth/hooks";
import { authorizeWithReddit, getLocalOAuthSnapshot, subscribeAuthChanges } from "./oauth/redditAuth";
import { getRedditOAuthClient } from "./oauth/redditOAuthClient";
import type { InboxTab, RedditActivityItem, RedditMessage, RedditSubreddit } from "./oauth/types";
import { isSafeHttpUrl } from "./oauth/urls";

type HubTab = "inbox" | "unread" | "comments" | "messages" | "saved" | "upvoted" | "subscriptions";

function isInboxTab(tab: HubTab): tab is InboxTab {
  return tab === "inbox" || tab === "unread" || tab === "comments" || tab === "messages";
}

function isActivityTab(tab: HubTab): tab is "saved" | "upvoted" {
  return tab === "saved" || tab === "upvoted";
}

function buildMessageMarkdown(msg: RedditMessage): string {
  const parts: string[] = [];
  const heading = msg.subject || (msg.wasComment ? "Comment Reply" : "Direct Message");
  parts.push(`## ${escapeMarkdownText(heading)}`);

  const rows: Array<[string, string]> = [];
  if (msg.author) rows.push(["From", `u/${escapeMarkdownText(msg.author)}`]);
  if (msg.dest) rows.push(["To", `u/${escapeMarkdownText(msg.dest)}`]);
  if (msg.subreddit) rows.push(["Subreddit", `r/${escapeMarkdownText(msg.subreddit)}`]);
  if (msg.linkTitle) rows.push(["Thread", escapeMarkdownText(msg.linkTitle)]);
  if (msg.createdAt) {
    const rel = formatRelativeTime(msg.createdAt);
    if (rel) rows.push(["Received", rel]);
  }
  rows.push(["Status", msg.unread ? "Unread" : "Read"]);
  if (msg.score !== undefined) rows.push(["Score", formatScore(msg.score)]);

  parts.push(buildKeyValueTable(rows, "Message", "Details"));
  parts.push(msg.body ? sanitizeUserMarkdown(msg.body) : "*[empty message]*");
  return parts.join("\n\n");
}

function MessageFullDetailView({ msg }: { msg: RedditMessage }) {
  const safeContext = msg.context && isSafeHttpUrl(msg.context) ? msg.context : "https://www.reddit.com/message/inbox/";
  return (
    <Detail
      navigationTitle={msg.subject || (msg.wasComment ? "Comment Reply" : "Direct Message")}
      markdown={buildMessageMarkdown(msg)}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open on Reddit" url={safeContext} icon={Icon.Globe} />
            <Action.CopyToClipboard
              title="Copy Message Text"
              content={msg.body}
              concealed={!msg.wasComment}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
          <AccountUtilitySection />
        </ActionPanel>
      }
    />
  );
}

function buildSubredditPreviewMarkdown(sub: RedditSubreddit): string {
  const parts: string[] = [];
  parts.push(`## ${escapeMarkdownText(sub.prefixed)}`);
  if (sub.title && sub.title.toLowerCase() !== sub.name.toLowerCase()) {
    parts.push(`*${escapeMarkdownText(sub.title)}*`);
  }

  const rows: Array<[string, string]> = [];
  if (sub.subscribers !== undefined) rows.push(["Members", formatScore(sub.subscribers)]);
  if (sub.activeUsers !== undefined) rows.push(["Active Now", formatScore(sub.activeUsers)]);
  if (sub.subredditType) rows.push(["Access", escapeMarkdownText(sub.subredditType)]);
  if (sub.nsfw) rows.push(["Content", "NSFW (18+)"]);
  if (sub.isModerator) rows.push(["Role", "Moderator"]);
  if (rows.length > 0) {
    parts.push(buildKeyValueTable(rows, "Community", "Details"));
  }

  if (sub.publicDescription) {
    parts.push(sanitizeUserMarkdown(sub.publicDescription));
  }
  return parts.join("\n\n");
}

export default function MyInboxCommand() {
  const [tab, setTab] = useState<HubTab>("inbox");
  const [isShowingDetail, setIsShowingDetail] = useState(true);
  const [authVersion, setAuthVersion] = useState(0);
  const [isAuthorizing, setIsAuthorizing] = useState(false);

  const inboxKeyRef = useRef(tab);
  const activityKeyRef = useRef(tab);
  const subsKeyRef = useRef(tab);

  useEffect(() => {
    return subscribeAuthChanges(() => {
      setAuthVersion((v) => v + 1);
    });
  }, []);

  const {
    data: localAuth,
    isLoading: isAuthLoading,
    revalidate: revalidateAuth,
  } = usePromise(
    async (version: number) => {
      void version;
      return getLocalOAuthSnapshot();
    },
    [authVersion],
    {
      onError: () => {},
    },
  );

  const signedIn = Boolean(localAuth?.signedIn);
  const hasClientId = Boolean(localAuth?.hasClientId);
  const inboxAbortRef = useRef<AbortController | undefined>(undefined);
  const activityAbortRef = useRef<AbortController | undefined>(undefined);
  const subsAbortRef = useRef<AbortController | undefined>(undefined);

  const inboxHook = usePromise(
    (selectedTab: HubTab, auth: number) => async (options: { cursor?: string }) => {
      void auth;
      inboxKeyRef.current = selectedTab;
      const where: InboxTab = isInboxTab(selectedTab) ? selectedTab : "inbox";
      const page = await getRedditOAuthClient().getInbox({
        where,
        limit: 25,
        after: options.cursor,
        signal: inboxAbortRef.current?.signal,
      });
      return {
        data: page.items,
        hasMore: page.hasMore,
        cursor: page.after,
      };
    },
    [tab, authVersion],
    {
      execute: signedIn && isInboxTab(tab),
      abortable: inboxAbortRef,
      failureToastOptions: {
        title: "Failed to Load Inbox",
      },
    },
  );

  const activityHook = usePromise(
    (selectedTab: HubTab, auth: number) => async (options: { cursor?: string }) => {
      void auth;
      activityKeyRef.current = selectedTab;
      const activityType: "saved" | "upvoted" = selectedTab === "upvoted" ? "upvoted" : "saved";
      const page = await getRedditOAuthClient().getUserActivity({
        tab: activityType,
        limit: 25,
        after: options.cursor,
        signal: activityAbortRef.current?.signal,
      });
      return {
        data: page.items,
        hasMore: page.hasMore,
        cursor: page.after,
      };
    },
    [tab, authVersion],
    {
      execute: signedIn && isActivityTab(tab),
      abortable: activityAbortRef,
      failureToastOptions: {
        title: tab === "upvoted" ? "Failed to Load Upvoted Items" : "Failed to Load Saved Items",
      },
    },
  );

  const subsHook = usePromise(
    (selectedTab: HubTab, auth: number) => async (options: { cursor?: string }) => {
      void auth;
      subsKeyRef.current = selectedTab;
      const page = await getRedditOAuthClient().getSubscriptions({
        limit: 50,
        after: options.cursor,
        signal: subsAbortRef.current?.signal,
      });
      return {
        data: page.items,
        hasMore: page.hasMore,
        cursor: page.after,
      };
    },
    [tab, authVersion],
    {
      execute: signedIn && tab === "subscriptions",
      abortable: subsAbortRef,
      failureToastOptions: {
        title: "Failed to Load Subscriptions",
      },
    },
  );

  const scopedInboxError = useScopedError(tab, inboxHook.error, inboxHook.isLoading, inboxKeyRef);
  const scopedActivityError = useScopedError(tab, activityHook.error, activityHook.isLoading, activityKeyRef);
  const scopedSubsError = useScopedError(tab, subsHook.error, subsHook.isLoading, subsKeyRef);

  const activeError = isInboxTab(tab) ? scopedInboxError : isActivityTab(tab) ? scopedActivityError : scopedSubsError;

  const activeLoading =
    isAuthLoading ||
    isAuthorizing ||
    (signedIn &&
      (isInboxTab(tab) ? inboxHook.isLoading : isActivityTab(tab) ? activityHook.isLoading : subsHook.isLoading));

  const activePagination = signedIn
    ? isInboxTab(tab)
      ? inboxHook.pagination
      : isActivityTab(tab)
        ? activityHook.pagination
        : subsHook.pagination
    : undefined;

  const messages: RedditMessage[] = useMemo(() => inboxHook.data ?? [], [inboxHook.data]);
  const activityItems: RedditActivityItem[] = useMemo(() => activityHook.data ?? [], [activityHook.data]);
  const subscriptions: RedditSubreddit[] = useMemo(() => subsHook.data ?? [], [subsHook.data]);

  const handleRefresh = () => {
    void revalidateAuth();
    if (!signedIn) return;
    if (isInboxTab(tab)) void inboxHook.revalidate();
    else if (isActivityTab(tab)) void activityHook.revalidate();
    else void subsHook.revalidate();
  };

  const handleDirectSignIn = async () => {
    if (isAuthorizing) return;
    setIsAuthorizing(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Signing In with Reddit..." });
      await authorizeWithReddit();
      toast.style = Toast.Style.Success;
      toast.title = "Signed In to Reddit";
    } catch (err) {
      await showFailureToast(err, { title: "Reddit Sign-In Failed" });
    } finally {
      setIsAuthorizing(false);
    }
  };

  const handleMarkMessageRead = async (msg: RedditMessage, read: boolean) => {
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: read ? "Marking as Read..." : "Marking as Unread...",
      });
      await getRedditOAuthClient().markMessageRead(msg, read);
      toast.style = Toast.Style.Success;
      toast.title = read ? "Marked as Read" : "Marked as Unread";
      void inboxHook.revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Update Message" });
    }
  };

  const handleMarkAllRead = async () => {
    const confirmed = await confirmAlert({
      title: "Mark All Inbox Messages as Read?",
      message: "All unread comment replies and direct messages will be marked as read on Reddit.",
      primaryAction: {
        title: "Mark All as Read",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Marking All as Read..." });
      await getRedditOAuthClient().markAllInboxRead();
      toast.style = Toast.Style.Success;
      toast.title = "All Messages Marked as Read";
      void inboxHook.revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Mark All as Read" });
    }
  };

  const handleUnsaveItem = async (fullname: string) => {
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Unsaving..." });
      await getRedditOAuthClient().setSaved(fullname, false);
      toast.style = Toast.Style.Success;
      toast.title = "Removed from Saved";
      void activityHook.revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Unsave" });
    }
  };

  const handleUnsubscribe = async (sub: RedditSubreddit) => {
    const confirmed = await confirmAlert({
      title: `Unsubscribe from ${sub.prefixed}?`,
      message: "You will stop seeing posts from this community in your Home feed.",
      primaryAction: {
        title: "Unsubscribe",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Unsubscribing from ${sub.prefixed}...` });
      await getRedditOAuthClient().setSubscribed(sub.name, false);
      toast.style = Toast.Style.Success;
      toast.title = `Unsubscribed from ${sub.prefixed}`;
      void subsHook.revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Unsubscribe" });
    }
  };

  if (!isAuthLoading && !signedIn) {
    return (
      <List isLoading={isAuthorizing} searchBarPlaceholder="Sign in with Reddit to access Inbox & Saved...">
        <List.EmptyView
          icon={Icon.PersonCircle}
          title="Sign In to View Inbox, Saved, and Subscriptions"
          description={
            hasClientId
              ? "Press Enter to authorize with your Reddit account via official OAuth2."
              : "Configure your free Reddit Installed App Client ID in Extension Preferences, then sign in via Reddit Account."
          }
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {hasClientId ? (
                  <>
                    <Action title="Sign in with Reddit" icon={Icon.PersonCircle} onAction={handleDirectSignIn} />
                    <Action
                      title="Manage Reddit Account"
                      icon={Icon.Key}
                      onAction={() => {
                        void openRedditAccountCommand();
                      }}
                    />
                    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  </>
                ) : (
                  <>
                    <Action
                      title="Set up Reddit Account"
                      icon={Icon.PersonCircle}
                      onAction={() => {
                        void openRedditAccountCommand();
                      }}
                    />
                    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  </>
                )}
              </ActionPanel.Section>
              <ActionPanel.Section title="Tools">
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={handleRefresh}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={activeLoading}
      isShowingDetail={isShowingDetail}
      pagination={activePagination}
      searchBarPlaceholder="Filter items..."
      searchBarAccessory={
        <List.Dropdown tooltip="Section" value={tab} onChange={(val) => setTab(val as HubTab)}>
          <List.Dropdown.Section title="Inbox">
            <List.Dropdown.Item title="Inbox (All)" value="inbox" icon={Icon.Tray} />
            <List.Dropdown.Item title="Unread" value="unread" icon={Icon.Envelope} />
            <List.Dropdown.Item title="Comment Replies" value="comments" icon={Icon.Message} />
            <List.Dropdown.Item title="Direct Messages" value="messages" icon={Icon.SpeechBubble} />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Personal">
            <List.Dropdown.Item title="Saved Items" value="saved" icon={Icon.Bookmark} />
            <List.Dropdown.Item title="Upvoted Items" value="upvoted" icon={Icon.ArrowUp} />
            <List.Dropdown.Item title="Subscribed Subreddits" value="subscriptions" icon={Icon.Star} />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {signedIn && isInboxTab(tab) && messages.length > 0 && (
        <List.Section title={`Messages (${messages.length})`}>
          {messages.map((msg, idx) => {
            const safeContext =
              msg.context && isSafeHttpUrl(msg.context) ? msg.context : "https://www.reddit.com/message/inbox/";
            const canReply = Boolean(msg.fullname);
            const canViewAuthor = Boolean(msg.author && msg.author !== "[deleted]" && msg.author !== "reddit");

            return (
              <List.Item
                key={`${msg.fullname}-${idx}`}
                title={msg.subject || truncateLine(msg.body, 70) || "Message"}
                subtitle={!isShowingDetail && msg.author ? `u/${msg.author}` : undefined}
                keywords={[msg.author ?? "", msg.subject ?? "", msg.subreddit ?? "", msg.body]}
                icon={{
                  source: msg.wasComment ? Icon.Message : Icon.Envelope,
                  tintColor: msg.unread ? Color.Orange : Color.SecondaryText,
                }}
                accessories={[
                  ...(msg.unread ? [{ tag: { value: "Unread", color: Color.Orange } }] : []),
                  ...(msg.createdAt ? [{ text: formatRelativeTime(msg.createdAt) }] : []),
                ]}
                detail={<List.Item.Detail markdown={buildMessageMarkdown(msg)} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {msg.wasComment && msg.context ? (
                        <Action.Push
                          title="Read Thread & Comments"
                          icon={Icon.Message}
                          target={<PostThreadView postRef={msg.context} />}
                        />
                      ) : (
                        <Action.Push
                          title="Read Full Message"
                          icon={Icon.Text}
                          target={<MessageFullDetailView msg={msg} />}
                        />
                      )}
                      <Action.OpenInBrowser title="Open on Reddit" url={safeContext} icon={Icon.Globe} />
                      <Action.CopyToClipboard
                        title="Copy Message Text"
                        content={msg.body}
                        concealed={!msg.wasComment}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action
                        title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setIsShowingDetail((prev) => !prev)}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Interact">
                      {canReply && (
                        <Action.Push
                          title={msg.wasComment ? "Reply to Comment" : "Reply to Message"}
                          icon={Icon.Message}
                          shortcut={modShortcut(["shift"], "r")}
                          target={
                            <ReplyCommentForm
                              targetFullname={msg.fullname}
                              targetLabel={`${msg.wasComment ? "Comment" : "Message"} from u/${msg.author ?? "reddit"}`}
                              targetPreview={msg.body}
                              onSubmitted={() => {
                                void inboxHook.revalidate();
                              }}
                            />
                          }
                        />
                      )}
                      <Action
                        title={msg.unread ? "Mark as Read" : "Mark as Unread"}
                        icon={msg.unread ? Icon.CheckCircle : Icon.Circle}
                        shortcut={modShortcut(["shift"], "m")}
                        onAction={() => handleMarkMessageRead(msg, msg.unread)}
                      />
                    </ActionPanel.Section>

                    {(canViewAuthor || msg.subreddit) && (
                      <ActionPanel.Section title="Explore">
                        {canViewAuthor && msg.author && (
                          <Action.Push
                            title="View Sender Profile"
                            icon={Icon.Person}
                            shortcut={modShortcut(["shift"], "p")}
                            target={<UserProfileView username={msg.author} />}
                          />
                        )}
                        {msg.subreddit && (
                          <Action.Push
                            title="Browse Subreddit"
                            icon={Icon.List}
                            target={<SubredditFeedView pushedSubreddit={msg.subreddit} />}
                          />
                        )}
                      </ActionPanel.Section>
                    )}

                    <AccountUtilitySection onRefresh={handleRefresh} />

                    <ActionPanel.Section title="Danger Zone">
                      <Action
                        title="Mark All as Read"
                        icon={Icon.Checkmark}
                        style={Action.Style.Destructive}
                        onAction={handleMarkAllRead}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      {signedIn && isActivityTab(tab) && activityItems.length > 0 && (
        <List.Section title={`${tab === "saved" ? "Saved" : "Upvoted"} (${activityItems.length})`}>
          {activityItems.map((item, idx) => {
            if (item.kind === "post" && item.post) {
              const post = item.post;
              const safeExternal = post.url && isSafeHttpUrl(post.url) ? post.url : undefined;
              return (
                <List.Item
                  key={`act-post-${post.fullname}-${idx}`}
                  title={post.title}
                  subtitle={!isShowingDetail ? `r/${post.subreddit}` : undefined}
                  keywords={[post.subreddit, post.author, post.title]}
                  icon={Icon.Document}
                  accessories={[
                    ...(post.score !== undefined ? [{ text: formatScore(post.score), tooltip: "Score" }] : []),
                    ...(post.createdAt ? [{ text: formatRelativeTime(post.createdAt) }] : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildPostPreviewMarkdown(post)} />}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action.Push
                          title="Read Thread & Comments"
                          icon={Icon.Message}
                          target={<PostThreadView postRef={post.permalink} initialPost={post} />}
                        />
                        <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                        {safeExternal && (
                          <Action.OpenInBrowser
                            title="Open Link in Browser"
                            url={safeExternal}
                            icon={Icon.Link}
                            shortcut={modShortcut(["shift"], "o")}
                          />
                        )}
                        <Action.Push
                          title="Read Full Post"
                          icon={Icon.Text}
                          shortcut={modShortcut([], "o")}
                          target={<PostFullDetailView post={post} />}
                        />
                        <Action.CopyToClipboard
                          title="Copy Post Link"
                          content={post.permalink}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "d")}
                          onAction={() => setIsShowingDetail((prev) => !prev)}
                        />
                      </ActionPanel.Section>
                      {tab === "saved" && (
                        <ActionPanel.Section title="Interact">
                          <Action
                            title="Unsave Post"
                            icon={Icon.Bookmark}
                            shortcut={modShortcut(["shift"], "s")}
                            onAction={() => handleUnsaveItem(post.fullname)}
                          />
                        </ActionPanel.Section>
                      )}
                      <ActionPanel.Section title="Explore">
                        <Action.Push
                          title="Browse Subreddit"
                          icon={Icon.List}
                          target={<SubredditFeedView pushedSubreddit={post.subreddit} />}
                        />
                        {post.author !== "[deleted]" && (
                          <Action.Push
                            title="View Author Profile"
                            icon={Icon.Person}
                            shortcut={modShortcut(["shift"], "p")}
                            target={<UserProfileView username={post.author} />}
                          />
                        )}
                      </ActionPanel.Section>
                      <AccountUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              );
            }

            if (item.kind === "comment" && item.comment) {
              const comment = item.comment;
              const threadRef = comment.permalink || comment.linkId;
              return (
                <List.Item
                  key={`act-comment-${comment.fullname}-${idx}`}
                  title={truncateLine(comment.body || "[empty comment]", 90)}
                  subtitle={!isShowingDetail && comment.subreddit ? `r/${comment.subreddit}` : undefined}
                  keywords={[comment.author, comment.subreddit ?? "", comment.body]}
                  icon={Icon.Message}
                  accessories={[
                    ...(comment.score !== undefined ? [{ text: formatScore(comment.score), tooltip: "Score" }] : []),
                    ...(comment.createdAt ? [{ text: formatRelativeTime(comment.createdAt) }] : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildCommentMarkdown(comment)} />}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        {threadRef && (
                          <Action.Push
                            title="Read Thread & Comments"
                            icon={Icon.Message}
                            target={<PostThreadView postRef={threadRef} />}
                          />
                        )}
                        {comment.permalink && (
                          <Action.OpenInBrowser
                            title="Open Comment on Reddit"
                            url={comment.permalink}
                            icon={Icon.Globe}
                          />
                        )}
                        <Action.Push
                          title="Read Full Comment"
                          icon={Icon.Text}
                          shortcut={threadRef || comment.permalink ? modShortcut([], "o") : undefined}
                          target={<CommentFullDetailView comment={comment} />}
                        />
                        <Action.CopyToClipboard
                          title="Copy Comment Text"
                          content={comment.body}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "d")}
                          onAction={() => setIsShowingDetail((prev) => !prev)}
                        />
                      </ActionPanel.Section>
                      {tab === "saved" && (
                        <ActionPanel.Section title="Interact">
                          <Action
                            title="Unsave Comment"
                            icon={Icon.Bookmark}
                            shortcut={modShortcut(["shift"], "s")}
                            onAction={() => handleUnsaveItem(comment.fullname)}
                          />
                        </ActionPanel.Section>
                      )}
                      <AccountUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              );
            }

            return null;
          })}
        </List.Section>
      )}

      {signedIn && tab === "subscriptions" && subscriptions.length > 0 && (
        <List.Section title={`Subscribed Subreddits (${subscriptions.length})`}>
          {subscriptions.map((sub, idx) => (
            <List.Item
              key={`sub-${sub.name}-${idx}`}
              title={sub.prefixed}
              subtitle={!isShowingDetail ? sub.title : undefined}
              keywords={[sub.name, sub.title ?? "", sub.publicDescription ?? ""]}
              icon={sub.icon ? { source: sub.icon } : Icon.Star}
              accessories={[
                ...(sub.subscribers !== undefined ? [{ text: formatScore(sub.subscribers), tooltip: "Members" }] : []),
              ]}
              detail={<List.Item.Detail markdown={buildSubredditPreviewMarkdown(sub)} />}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.Push
                      title="Browse Subreddit"
                      icon={Icon.List}
                      target={<SubredditFeedView pushedSubreddit={sub.name} />}
                    />
                    <Action.OpenInBrowser title="Open Subreddit in Browser" url={sub.url} icon={Icon.Globe} />
                    <Action.Push
                      title="Inspect Subreddit Info"
                      icon={Icon.Info}
                      shortcut={modShortcut(["shift"], "i")}
                      target={<SubredditInfoView subreddit={sub.name} />}
                    />
                    <Action.CopyToClipboard
                      title="Copy Subreddit Link"
                      content={sub.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action
                      title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                      icon={Icon.Sidebar}
                      shortcut={modShortcut(["shift"], "d")}
                      onAction={() => setIsShowingDetail((prev) => !prev)}
                    />
                  </ActionPanel.Section>
                  <AccountUtilitySection onRefresh={handleRefresh} />
                  <ActionPanel.Section title="Danger Zone">
                    <Action
                      title="Unsubscribe from Subreddit"
                      icon={Icon.MinusCircle}
                      style={Action.Style.Destructive}
                      onAction={() => handleUnsubscribe(sub)}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {!activeLoading &&
        signedIn &&
        ((isInboxTab(tab) && messages.length === 0) ||
          (isActivityTab(tab) && activityItems.length === 0) ||
          (tab === "subscriptions" && subscriptions.length === 0)) && (
          <List.EmptyView
            icon={activeError ? { source: Icon.ExclamationMark, tintColor: Color.Red } : Icon.Tray}
            title={activeError ? "Could Not Load Section" : "Nothing Here Yet"}
            description={
              activeError
                ? getErrorMessage(activeError)
                : tab === "unread"
                  ? "You are all caught up on unread messages."
                  : "No items were returned for this section."
            }
            actions={
              <ActionPanel>
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                <AccountUtilitySection />
              </ActionPanel>
            }
          />
        )}
    </List>
  );
}
