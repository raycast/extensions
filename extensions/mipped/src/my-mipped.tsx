import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { ExtensionActionSection, importCookiesFromClipboard } from "./components/CommonActions";
import { CookieManagerForm } from "./components/CookieManagerForm";
import { DirectMessageReaderView, StartDirectMessageForm } from "./components/DirectMessageViews";
import { JumpToPageForm } from "./components/ThreadForms";
import { ThreadReaderView } from "./components/ThreadReaderView";
import { UserProfileView } from "./components/UserProfileView";
import { mippedClient } from "./lib/client";
import { MippedError, getErrorDescription } from "./lib/errors";
import { useScopedRequestState, useSessionVersion } from "./lib/hooks";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "./lib/markdown";
import type { AlertItem, BookmarkItem, DirectMessageSummary, SessionStatus } from "./lib/types";
import { FORUM_BASE, parseThreadRefInput } from "./lib/urls";

type PersonalTab = "overview" | "dms" | "alerts" | "bookmarks";

interface MyMippedPayload {
  key: string;
  status?: SessionStatus;
  conversations?: DirectMessageSummary[];
  alerts?: AlertItem[];
  bookmarks?: BookmarkItem[];
  totalPages: number;
}

function buildSessionStatusMarkdown(status: SessionStatus): string {
  const parts: string[] = [];
  if (status.logged_in) {
    parts.push(`## Signed In as ${escapeMarkdownText(status.username || "Mipped Member")}`);
    if (status.user_title) {
      parts.push(`*${escapeMarkdownText(status.user_title)}*`);
    }
    if (status.stats) {
      const statRows: Array<[string, string]> = [
        ["Messages", formatCount(status.stats.messages)],
        ["Reactions", formatCount(status.stats.reactions)],
        ["Reputation", formatCount(status.stats.reputation)],
        ["Trophy Points", formatCount(status.stats.points)],
      ];
      if (status.stats.registered_date) {
        statRows.push(["Joined", escapeMarkdownText(status.stats.registered_date)]);
      }
      if (status.stats.days_registered !== undefined) {
        statRows.push(["Days Registered", formatCount(status.stats.days_registered)]);
      }
      parts.push(buildKeyValueTable(statRows, "Account Stat", "Value"));
    }
  } else {
    parts.push("## Guest Mode (Not Signed In)");
    parts.push(
      "Public Mipped browsing works without sign-in. To access Direct Messages, Alerts, Bookmarks, and posting actions, copy mipped.com cookies from your browser and use **Configure Session Cookies** or **Import Cookies from Clipboard**.",
    );
  }

  const sessionRows: Array<[string, string]> = [
    ["Cookie Source", escapeMarkdownText(status.cookie_source_label)],
    ["Loaded Cookies", status.cookie_names.length > 0 ? escapeMarkdownText(status.cookie_names.join(", ")) : "None"],
    ["Auth Cookies", status.has_auth_cookies ? "Present (xf_user / xf_session)" : "Not present"],
    ["Cloudflare Clearance", status.has_cf_clearance ? "Present (cf_clearance)" : "Not present"],
    [
      "User-Agent",
      status.user_agent_source === "preference"
        ? "Custom (Extension Preferences)"
        : status.user_agent_source === "bundle"
          ? "From Cookie Bundle / cURL"
          : "Default",
    ],
    [
      "HTTP Proxy",
      status.proxy_display
        ? `${escapeMarkdownText(status.proxy_display)} (${status.proxy_source === "preference" ? "Preferences" : "Bundle"})`
        : "Direct connection",
    ],
  ];

  if (status.rotated_overlay_count > 0) {
    sessionRows.push(["Rotated Cookie Overlay", `${status.rotated_overlay_count} active (encrypted LocalStorage)`]);
  }
  if (status.preference_overrides_saved) {
    sessionRows.push(["Source Note", "Session Cookies preference currently overrides saved Cookie Manager cookies."]);
  }
  parts.push("### Session Diagnostics\n\n" + buildKeyValueTable(sessionRows, "Setting", "Status"));

  if (status.warning) {
    parts.push(`> **Notice:** ${escapeMarkdownText(status.warning)}`);
  }

  return sanitizeMarkdownForRaycast(parts.join("\n\n"));
}

export default function MyMippedCommand() {
  const [tab, setTab] = useState<PersonalTab>("overview");
  const [page, setPage] = useState(1);
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${tab}|${page}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (activeTab: PersonalTab, pg: number, ver: number): Promise<MyMippedPayload> => {
      const key = `${activeTab}|${pg}|${ver}`;
      activeFetchKeyRef.current = key;
      const signal = abortable.current?.signal;

      if (activeTab === "overview") {
        const status = await mippedClient.getSessionStatus(true, signal);
        return { key, status, totalPages: 1 };
      }
      if (activeTab === "dms") {
        const res = await mippedClient.listDirectMessages(pg, signal);
        return { key, conversations: res.conversations, totalPages: res.total_pages };
      }
      if (activeTab === "alerts") {
        const res = await mippedClient.getAlerts(pg, signal);
        return { key, alerts: res.alerts, totalPages: res.total_pages };
      }
      const res = await mippedClient.listBookmarks(pg, signal);
      return { key, bookmarks: res.bookmarks, totalPages: res.total_pages };
    },
    [tab, page, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load My Mipped",
      },
    },
  );

  const activeData = data?.key === requestKey ? data : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const effectiveLoading = isKeyLoading(true);
  const totalPages = activeData?.totalPages ?? 1;
  const isAuthError = activeError instanceof MippedError && activeError.code === "AUTH_REQUIRED";

  async function handleRemoveBookmark(item: BookmarkItem) {
    if (!item.post_id) return;
    const confirmed = await confirmAlert({
      title: "Remove Bookmark?",
      message: `Remove "${truncateText(item.title, 70).text}" from your Mipped bookmarks?`,
      primaryAction: {
        title: "Remove Bookmark",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Removing Bookmark..." });
      await mippedClient.toggleBookmark(item.post_id, "remove");
      toast.style = Toast.Style.Success;
      toast.title = "Bookmark Removed";
      revalidate();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  async function handleLeaveConversation(conv: DirectMessageSummary) {
    const confirmed = await confirmAlert({
      title: "Leave Direct Message Conversation?",
      message: `Leave "${conv.title}"? You will no longer see it in your inbox.`,
      primaryAction: {
        title: "Leave Conversation",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Leaving Conversation..." });
      await mippedClient.leaveDirectMessage(conv.conversation_id || conv.url);
      toast.style = Toast.Style.Success;
      toast.title = "Left Conversation";
      revalidate();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  async function handleMarkAllAlertsRead() {
    const confirmed = await confirmAlert({
      title: "Mark All Alerts Read?",
      message: "Mark all unread Mipped alerts as read? This cannot be undone.",
      primaryAction: {
        title: "Mark All Read",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Marking Alerts Read..." });
      await mippedClient.markAlertsRead();
      toast.style = Toast.Style.Success;
      toast.title = "All Alerts Marked Read";
      revalidate();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  function renderPaginationActions() {
    if (tab === "overview" || totalPages <= 1) return null;
    return (
      <ActionPanel.Section title="Pagination">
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
        <Action.Push
          title="Jump to Page"
          icon={Icon.Hashtag}
          shortcut={modShortcut(["shift"], "g")}
          target={<JumpToPageForm currentPage={page} totalPages={totalPages} onJump={(t) => setPage(t)} />}
        />
      </ActionPanel.Section>
    );
  }

  const status = tab === "overview" ? activeData?.status : undefined;
  const conversations = tab === "dms" ? (activeData?.conversations ?? []) : [];
  const alerts = tab === "alerts" ? (activeData?.alerts ?? []) : [];
  const bookmarks = tab === "bookmarks" ? (activeData?.bookmarks ?? []) : [];

  const hasContent = Boolean(status) || conversations.length > 0 || alerts.length > 0 || bookmarks.length > 0;
  const showDetailPane = tab === "overview" && Boolean(status);

  return (
    <List
      isLoading={effectiveLoading}
      isShowingDetail={showDetailPane}
      searchBarPlaceholder={
        tab === "dms"
          ? "Filter direct messages..."
          : tab === "alerts"
            ? "Filter alerts..."
            : tab === "bookmarks"
              ? "Filter bookmarks..."
              : "Filter My Mipped items..."
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="My Mipped Section"
          value={tab}
          onChange={(val) => {
            setTab(val as PersonalTab);
            setPage(1);
          }}
        >
          <List.Dropdown.Item title="Session & Overview" value="overview" icon={Icon.PersonCircle} />
          <List.Dropdown.Item title="Direct Messages" value="dms" icon={Icon.Envelope} />
          <List.Dropdown.Item title="Alerts" value="alerts" icon={Icon.Bell} />
          <List.Dropdown.Item title="Bookmarks" value="bookmarks" icon={Icon.Bookmark} />
        </List.Dropdown>
      }
    >
      {activeError && !hasContent ? (
        <List.EmptyView
          icon={isAuthError ? Icon.Lock : Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!isAuthError}
                promoteCookies={isAuthError}
                onSessionUpdated={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : !hasContent && !effectiveLoading ? (
        <List.EmptyView
          icon={tab === "dms" ? Icon.Envelope : tab === "alerts" ? Icon.Bell : Icon.Bookmark}
          title={
            tab === "dms"
              ? "No Direct Messages"
              : tab === "alerts"
                ? "No Alerts"
                : tab === "bookmarks"
                  ? "No Bookmarks"
                  : "Session Unavailable"
          }
          description={
            tab === "dms"
              ? "Your Mipped inbox has no conversations on this page."
              : tab === "alerts"
                ? "You have no alerts on this page."
                : "You have no saved bookmarks on this page."
          }
          actions={
            <ActionPanel>
              {tab === "dms" && (
                <Action.Push
                  title="New Direct Message"
                  icon={Icon.Envelope}
                  target={<StartDirectMessageForm onCreated={revalidate} />}
                />
              )}
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh={tab !== "dms"} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {status && (
            <>
              <List.Section title="Session Status" subtitle={status.logged_in ? "Verified Live" : "Guest Mode"}>
                <List.Item
                  key="session-status-0"
                  icon={
                    status.logged_in
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : { source: Icon.PersonCircle, tintColor: Color.SecondaryText }
                  }
                  title={status.logged_in ? status.username || "Signed In" : "Not Signed In (Guest)"}
                  subtitle={status.cookie_source_label}
                  accessories={[
                    ...(status.logged_in && status.unread && status.unread.direct_messages > 0
                      ? [{ tag: { value: `${status.unread.direct_messages} DM`, color: Color.Blue } }]
                      : []),
                    ...(status.logged_in && status.unread && status.unread.alerts > 0
                      ? [{ tag: { value: `${status.unread.alerts} alerts`, color: Color.Orange } }]
                      : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildSessionStatusMarkdown(status)} />}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Session">
                        <Action.Push
                          title="Configure Session Cookies"
                          icon={Icon.Key}
                          target={<CookieManagerForm onSaved={revalidate} />}
                        />
                        <Action title="Refresh Session Status" icon={Icon.ArrowClockwise} onAction={revalidate} />
                        <Action
                          title="Import Cookies from Clipboard"
                          icon={Icon.Clipboard}
                          shortcut={modShortcut(["shift"], "i")}
                          onAction={() => void importCookiesFromClipboard(revalidate)}
                        />
                        {status.logged_in && status.user_id && (
                          <Action.Push
                            title="Inspect My Profile"
                            icon={Icon.Person}
                            shortcut={modShortcut(["shift"], "u")}
                            target={<UserProfileView userRef={status.user_id} usernameHint={status.username} />}
                          />
                        )}
                        <Action.OpenInBrowser title="Open Mipped in Browser" url={FORUM_BASE} />
                        <Action
                          title="Open Extension Preferences"
                          icon={Icon.Gear}
                          onAction={openExtensionPreferences}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              </List.Section>

              <List.Section title="Personal Hub">
                <List.Item
                  key="hub-dms-0"
                  icon={{ source: Icon.Envelope, tintColor: Color.Blue }}
                  title="Direct Messages"
                  accessories={
                    status.unread && status.unread.direct_messages > 0
                      ? [{ tag: { value: `${status.unread.direct_messages} unread`, color: Color.Blue } }]
                      : undefined
                  }
                  detail={<List.Item.Detail markdown={buildSessionStatusMarkdown(status)} />}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Open Direct Messages"
                        icon={Icon.Envelope}
                        onAction={() => {
                          setTab("dms");
                          setPage(1);
                        }}
                      />
                      <Action.OpenInBrowser title="Open Inbox in Browser" url={`${FORUM_BASE}direct-messages/`} />
                      <Action.Push
                        title="New Direct Message"
                        icon={Icon.NewDocument}
                        shortcut={modShortcut(["shift"], "n")}
                        target={<StartDirectMessageForm onCreated={revalidate} />}
                      />
                      <ExtensionActionSection onRefresh={revalidate} onSessionUpdated={revalidate} />
                    </ActionPanel>
                  }
                />
                <List.Item
                  key="hub-alerts-1"
                  icon={{ source: Icon.Bell, tintColor: Color.Orange }}
                  title="Alerts"
                  accessories={
                    status.unread && status.unread.alerts > 0
                      ? [{ tag: { value: `${status.unread.alerts} unread`, color: Color.Orange } }]
                      : undefined
                  }
                  detail={<List.Item.Detail markdown={buildSessionStatusMarkdown(status)} />}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Open Alerts"
                        icon={Icon.Bell}
                        onAction={() => {
                          setTab("alerts");
                          setPage(1);
                        }}
                      />
                      <Action.OpenInBrowser title="Open Alerts in Browser" url={`${FORUM_BASE}account/alerts`} />
                      <ExtensionActionSection onRefresh={revalidate} onSessionUpdated={revalidate} />
                    </ActionPanel>
                  }
                />
                <List.Item
                  key="hub-bookmarks-2"
                  icon={{ source: Icon.Bookmark, tintColor: Color.Green }}
                  title="Bookmarks"
                  detail={<List.Item.Detail markdown={buildSessionStatusMarkdown(status)} />}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Open Bookmarks"
                        icon={Icon.Bookmark}
                        onAction={() => {
                          setTab("bookmarks");
                          setPage(1);
                        }}
                      />
                      <Action.OpenInBrowser title="Open Bookmarks in Browser" url={`${FORUM_BASE}account/bookmarks`} />
                      <ExtensionActionSection onRefresh={revalidate} onSessionUpdated={revalidate} />
                    </ActionPanel>
                  }
                />
              </List.Section>

              <List.Section title="Cookie & Session Setup">
                <List.Item
                  key="setup-form-0"
                  icon={Icon.Key}
                  title="Configure Session Cookies"
                  subtitle="Paste Cookie header, JSON, cookies.txt, cURL, or Request Headers"
                  detail={<List.Item.Detail markdown={buildSessionStatusMarkdown(status)} />}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Open Cookie Manager"
                        icon={Icon.Key}
                        target={<CookieManagerForm onSaved={revalidate} />}
                      />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                      <Action
                        title="Import Cookies from Clipboard"
                        icon={Icon.Clipboard}
                        shortcut={modShortcut(["shift"], "i")}
                        onAction={() => void importCookiesFromClipboard(revalidate)}
                      />
                    </ActionPanel>
                  }
                />
                <List.Item
                  key="setup-clipboard-1"
                  icon={Icon.Clipboard}
                  title="Import Cookies from Clipboard"
                  subtitle="1-click import from copied browser cookies, JSON bundle, or cURL"
                  detail={<List.Item.Detail markdown={buildSessionStatusMarkdown(status)} />}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Import Cookies from Clipboard"
                        icon={Icon.Clipboard}
                        onAction={() => void importCookiesFromClipboard(revalidate)}
                      />
                      <Action.Push
                        title="Open Cookie Manager"
                        icon={Icon.Key}
                        target={<CookieManagerForm onSaved={revalidate} />}
                      />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel>
                  }
                />
              </List.Section>
            </>
          )}

          {tab === "dms" && conversations.length > 0 && (
            <List.Section
              title="Direct Messages"
              subtitle={`Page ${page} of ${totalPages} · ${conversations.length} conversations`}
            >
              {conversations.map((conv, idx) => (
                <List.Item
                  key={`conv-${conv.conversation_id}-${idx}`}
                  icon={
                    conv.unread
                      ? { source: Icon.Envelope, tintColor: Color.Blue }
                      : { source: Icon.Envelope, tintColor: Color.SecondaryText }
                  }
                  title={truncateText(conv.title, 74).text}
                  subtitle={conv.participants.join(", ")}
                  accessories={[
                    ...(conv.unread ? [{ tag: { value: "Unread", color: Color.Blue } }] : []),
                    ...(conv.starred ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }] : []),
                    ...(conv.replies ? [{ text: `${conv.replies} replies` }] : []),
                    ...(conv.last_message_at ? [{ text: formatDisplayDate(conv.last_message_at) }] : []),
                  ]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Conversation">
                        <Action.Push
                          title="Open Conversation"
                          icon={Icon.Eye}
                          target={
                            <DirectMessageReaderView
                              conversationRef={conv.conversation_id || conv.url}
                              titleHint={conv.title}
                              onChanged={revalidate}
                            />
                          }
                        />
                        <Action.OpenInBrowser title="Open Conversation in Browser" url={conv.url} />
                        <Action.Push
                          title="New Direct Message"
                          icon={Icon.NewDocument}
                          shortcut={modShortcut(["shift"], "n")}
                          target={<StartDirectMessageForm onCreated={revalidate} />}
                        />
                        <Action.CopyToClipboard
                          title="Copy Conversation URL"
                          content={conv.url}
                          concealed
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      {renderPaginationActions()}
                      <ExtensionActionSection onRefresh={revalidate} onSessionUpdated={revalidate} />
                      <ActionPanel.Section title="Manage Conversation">
                        <Action
                          title="Leave Conversation"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          onAction={() => void handleLeaveConversation(conv)}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {tab === "alerts" && alerts.length > 0 && (
            <List.Section title="Alerts" subtitle={`Page ${page} of ${totalPages} · ${alerts.length} alerts`}>
              {alerts.map((alert, idx) => {
                const parsedLink = alert.url ? parseThreadRefInput(alert.url) : null;
                return (
                  <List.Item
                    key={`alert-${alert.alert_id ?? idx}-${idx}`}
                    icon={
                      alert.unread
                        ? { source: Icon.Bell, tintColor: Color.Orange }
                        : { source: Icon.Bell, tintColor: Color.SecondaryText }
                    }
                    title={truncateText(alert.text, 88).text}
                    subtitle={alert.actor}
                    accessories={[
                      ...(alert.unread ? [{ tag: { value: "Unread", color: Color.Orange } }] : []),
                      ...(alert.created_at ? [{ text: formatDisplayDate(alert.created_at) }] : []),
                    ]}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Alert">
                          {parsedLink && alert.url ? (
                            <Action.Push
                              title="Open in Thread Reader"
                              icon={Icon.Book}
                              target={
                                <ThreadReaderView
                                  threadRef={alert.url}
                                  initialPage={parsedLink.page}
                                  focusPostId={parsedLink.postId}
                                />
                              }
                            />
                          ) : null}
                          <Action.OpenInBrowser
                            title="Open in Browser"
                            url={alert.url || `${FORUM_BASE}account/alerts`}
                          />
                          <Action.CopyToClipboard
                            title="Copy Alert Text"
                            content={alert.text}
                            concealed
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        {renderPaginationActions()}
                        <ExtensionActionSection onRefresh={revalidate} onSessionUpdated={revalidate} />
                        <ActionPanel.Section title="Manage Alerts">
                          <Action
                            title="Mark All Alerts Read"
                            icon={Icon.CheckCircle}
                            style={Action.Style.Destructive}
                            shortcut={modShortcut(["shift"], "m")}
                            onAction={() => void handleMarkAllAlertsRead()}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {tab === "bookmarks" && bookmarks.length > 0 && (
            <List.Section title="Bookmarks" subtitle={`Page ${page} of ${totalPages} · ${bookmarks.length} bookmarks`}>
              {bookmarks.map((bm, idx) => {
                const parsedLink = bm.url ? parseThreadRefInput(bm.url) : null;
                return (
                  <List.Item
                    key={`bm-${bm.post_id ?? bm.url ?? idx}-${idx}`}
                    icon={{ source: Icon.Bookmark, tintColor: Color.Green }}
                    title={truncateText(bm.title, 78).text}
                    subtitle={bm.note || bm.author}
                    accessories={[
                      ...(bm.labels && bm.labels.length > 0
                        ? [{ tag: { value: bm.labels.join(", "), color: Color.SecondaryText } }]
                        : []),
                      ...(bm.created_at ? [{ text: formatDisplayDate(bm.created_at) }] : []),
                    ]}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Bookmark">
                          {parsedLink && bm.url ? (
                            <Action.Push
                              title="Open in Thread Reader"
                              icon={Icon.Book}
                              target={
                                <ThreadReaderView
                                  threadRef={bm.url}
                                  initialPage={parsedLink.page}
                                  focusPostId={bm.post_id ?? parsedLink.postId}
                                  titleHint={bm.title}
                                />
                              }
                            />
                          ) : null}
                          <Action.OpenInBrowser
                            title="Open in Browser"
                            url={bm.url || `${FORUM_BASE}account/bookmarks`}
                          />
                          {bm.url && (
                            <Action.CopyToClipboard
                              title="Copy Bookmark URL"
                              content={bm.url}
                              shortcut={Keyboard.Shortcut.Common.Copy}
                            />
                          )}
                        </ActionPanel.Section>
                        {renderPaginationActions()}
                        <ExtensionActionSection onRefresh={revalidate} onSessionUpdated={revalidate} />
                        {bm.post_id && (
                          <ActionPanel.Section title="Manage Bookmark">
                            <Action
                              title="Remove Bookmark"
                              icon={Icon.Trash}
                              style={Action.Style.Destructive}
                              onAction={() => void handleRemoveBookmark(bm)}
                            />
                          </ActionPanel.Section>
                        )}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
