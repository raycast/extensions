import { useEffect, useRef, useState } from "react";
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
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  ErrorEmptyView,
  RuTrackerCommonSection,
  getSafeForumUrl,
  handleDownloadTorrentAction,
} from "./components/CommonActions";
import { CookieManagerForm } from "./components/CookieManagerForm";
import { FileListView } from "./components/FileListView";
import { PmDetailView } from "./components/PmDetailView";
import { TopicDetailView } from "./components/TopicDetailView";
import { clearPublicCache } from "./lib/cache";
import { clearStoredSessionBundle } from "./lib/cookies";
import { formatCount, formatShortDate, modShortcut } from "./lib/format";
import { getSessionStatus, listBookmarksPage, listPrivateMessagesPage, mutateBookmark } from "./lib/service";
import type {
  BookmarkItem,
  BookmarksPageResult,
  ExtensionPreferences,
  PmFolder,
  PmFolderResult,
  SessionStatusResult,
} from "./lib/types";
import { useSessionVersion } from "./lib/use-session-version";

type HubSection = "bookmarks" | PmFolder | "session";

const SECTION_LABELS: Record<HubSection, string> = {
  bookmarks: "Bookmarks",
  inbox: "Messages — Inbox",
  sentbox: "Messages — Sent",
  outbox: "Messages — Outbox",
  savebox: "Messages — Saved",
  session: "Session & Proxy Status",
};

type HubDataPayload =
  | { kind: "bookmarks"; key: string; data: BookmarksPageResult }
  | { kind: "pm"; key: string; folder: PmFolder; data: PmFolderResult }
  | { kind: "session"; key: string; data: SessionStatusResult };

export default function BookmarksAndPmCommand() {
  const [section, setSection] = useState<HubSection>("bookmarks");
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);
  const activeKey = `${section}:${sessionVersion}`;
  const activeFetchKeyRef = useRef(activeKey);
  const [errorState, setErrorState] = useState<{ key: string; error: Error } | null>(null);

  const {
    data: result,
    error: baseError,
    isLoading,
    revalidate,
  } = usePromise(
    async (sec: HubSection, sv: number): Promise<HubDataPayload> => {
      const prefs = getPreferenceValues<ExtensionPreferences>();
      const key = `${sec}:${sv}`;
      activeFetchKeyRef.current = key;
      const signal = abortable.current?.signal;

      if (sec === "bookmarks") {
        return { kind: "bookmarks", key, data: await listBookmarksPage(prefs, 1, signal) };
      }
      if (sec === "session") {
        return { kind: "session", key, data: await getSessionStatus(prefs, true, signal) };
      }
      return { kind: "pm", key, folder: sec, data: await listPrivateMessagesPage(prefs, sec, 1, signal) };
    },
    [section, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Account Data" },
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

  // Guard against cross-section data and error bleed while switching dropdown tabs.
  const matchedResult = result?.key === activeKey ? result : null;
  const scopedError = errorState?.key === activeKey ? errorState.error : undefined;
  const effectiveLoading = isLoading || (!matchedResult && !scopedError);

  async function handleRemoveBookmark(item: BookmarkItem) {
    const confirmed = await confirmAlert({
      title: "Remove Bookmark?",
      message: `Remove "${item.title}" from your RuTracker bookmarks?`,
      primaryAction: {
        title: "Remove Bookmark",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Removing Bookmark",
      message: `Topic #${item.topic_id}...`,
    });
    try {
      const prefs = getPreferenceValues<ExtensionPreferences>();
      await mutateBookmark(prefs, "remove", item.topic_id, item.forum_id);
      toast.style = Toast.Style.Success;
      toast.title = "Bookmark Removed";
      toast.message = item.title;
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Remove Bookmark" });
    }
  }

  async function handleClearLocalCookies() {
    const confirmed = await confirmAlert({
      title: "Clear Saved Session Cookies?",
      message: "Remove cookies saved in Cookie Manager (encrypted LocalStorage)?",
      primaryAction: {
        title: "Clear Cookies",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      await clearStoredSessionBundle();
      await showToast({
        style: Toast.Style.Success,
        title: "Saved Cookies Cleared",
      });
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Clear Cookies" });
    }
  }

  function renderSessionActions(status: SessionStatusResult) {
    return (
      <ActionPanel>
        <ActionPanel.Section title="Session">
          <Action.Push
            title="Manage Session Cookies"
            icon={Icon.Key}
            target={<CookieManagerForm onSaved={() => void revalidate()} />}
          />
          <Action
            title="Verify Session Now"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => void revalidate()}
          />
          <Action.OpenInBrowser
            title="Open RuTracker in Browser"
            icon={Icon.Globe}
            url={getSafeForumUrl()}
            shortcut={modShortcut(["shift"], "g")}
          />
          <Action
            title="Clear Public Cache"
            icon={Icon.Eraser}
            onAction={() => {
              clearPublicCache();
              void showToast({
                style: Toast.Style.Success,
                title: "Public Cache Cleared",
                message: "Forum directory cache cleared.",
              });
            }}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel.Section>
        {status.cookie_source === "local_storage" && (
          <ActionPanel.Section title="Danger Zone">
            <Action
              title="Clear Saved Cookies"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => void handleClearLocalCookies()}
            />
          </ActionPanel.Section>
        )}
      </ActionPanel>
    );
  }

  function renderContent() {
    if (scopedError && !matchedResult) {
      return <ErrorEmptyView error={scopedError} onRefresh={revalidate} />;
    }

    if (!matchedResult) {
      return null;
    }

    if (matchedResult.kind === "bookmarks") {
      const bm = matchedResult.data;
      if (bm.items.length === 0) {
        return (
          <List.EmptyView
            icon={Icon.Bookmark}
            title="No Bookmarks"
            description={bm.forum_message || "You have no bookmarked RuTracker topics yet."}
            actions={
              <ActionPanel>
                <RuTrackerCommonSection onRefresh={revalidate} primaryRefresh={true} />
              </ActionPanel>
            }
          />
        );
      }

      return (
        <List.Section
          title="RuTracker Bookmarks"
          subtitle={`${formatCount(bm.items.length)} bookmark(s)${bm.total_pages > 1 ? ` · Page ${bm.page} of ${bm.total_pages}` : ""}`}
        >
          {bm.items.map((item) => (
            <List.Item
              key={item.topic_id}
              icon={item.has_unread ? { source: Icon.Dot, tintColor: Color.Blue } : Icon.Bookmark}
              title={item.title}
              subtitle={item.forum_name}
              keywords={[String(item.topic_id), item.forum_name ?? "", item.author ?? ""]}
              accessories={[
                ...(item.has_unread ? [{ tag: { value: "Unread", color: Color.Blue } }] : []),
                ...(item.replies !== undefined
                  ? [{ tag: { value: `${formatCount(item.replies)} replies`, color: Color.SecondaryText } }]
                  : []),
                ...(item.last_post_at ? [{ text: formatShortDate(item.last_post_at) }] : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Bookmark">
                    <Action.Push
                      title="Inspect Topic"
                      icon={Icon.Eye}
                      target={
                        <TopicDetailView
                          topicRef={item.topic_id}
                          titleHint={item.title}
                          isBookmarked={true}
                          onBookmarkChanged={() => void revalidate()}
                        />
                      }
                    />
                    <Action.OpenInBrowser title="Open Topic in Browser" url={item.url} />
                    <Action.Push
                      title="View File List"
                      icon={Icon.List}
                      shortcut={modShortcut(["shift"], "f")}
                      target={<FileListView topicId={item.topic_id} topicTitle={item.title} topicUrl={item.url} />}
                    />
                    <Action
                      title="Download Torrent File"
                      icon={Icon.Download}
                      shortcut={modShortcut(["shift"], "d")}
                      onAction={() => void handleDownloadTorrentAction(item.topic_id)}
                    />
                    <Action.CopyToClipboard
                      title="Copy Topic URL"
                      content={item.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  <RuTrackerCommonSection onRefresh={revalidate} />
                  <ActionPanel.Section title="Danger Zone">
                    <Action
                      title="Remove Bookmark"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => void handleRemoveBookmark(item)}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      );
    }

    if (matchedResult.kind === "pm") {
      const pm = matchedResult.data;
      if (pm.items.length === 0) {
        return (
          <List.EmptyView
            icon={Icon.Envelope}
            title={`No Messages in ${SECTION_LABELS[matchedResult.folder].replace("Messages — ", "")}`}
            description={pm.forum_message || "This private message folder is empty."}
            actions={
              <ActionPanel>
                <RuTrackerCommonSection onRefresh={revalidate} primaryRefresh={true} />
              </ActionPanel>
            }
          />
        );
      }

      return (
        <List.Section
          title={SECTION_LABELS[matchedResult.folder]}
          subtitle={`${formatCount(pm.items.length)} message(s)`}
        >
          {pm.items.map((msg) => (
            <List.Item
              key={msg.pm_id}
              icon={msg.is_unread ? { source: Icon.Envelope, tintColor: Color.Blue } : Icon.Envelope}
              title={msg.subject}
              subtitle={msg.user}
              keywords={[msg.user ?? "", String(msg.pm_id)]}
              accessories={[
                ...(msg.is_unread ? [{ tag: { value: "Unread", color: Color.Blue } }] : []),
                ...(msg.date ? [{ text: formatShortDate(msg.date) }] : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Message">
                    <Action.Push
                      title="Read Message"
                      icon={Icon.Eye}
                      target={<PmDetailView pmId={msg.pm_id} folder={matchedResult.folder} subjectHint={msg.subject} />}
                    />
                    <Action.OpenInBrowser title="Open Message in Browser" url={msg.url} />
                    <Action.CopyToClipboard title="Copy Subject" content={msg.subject} />
                    <Action.CopyToClipboard
                      title="Copy Message URL"
                      content={msg.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  <RuTrackerCommonSection onRefresh={revalidate} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      );
    }

    // Session & Proxy Status view
    const status = matchedResult.data;
    const statusActions = renderSessionActions(status);

    return (
      <>
        <List.Section title="Account & Authentication" subtitle={status.verified ? "Live Verified" : "Unverified"}>
          <List.Item
            icon={
              status.logged_in
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : { source: Icon.XMarkCircle, tintColor: status.warning ? Color.Red : Color.SecondaryText }
            }
            title="Account Status"
            subtitle={
              status.logged_in
                ? `${status.username ?? "Authenticated"}${status.user_id ? ` (UID ${status.user_id})` : ""}`
                : "Not Signed In (Guest Mode)"
            }
            accessories={[
              {
                tag: {
                  value: status.logged_in ? "Signed In" : "Guest",
                  color: status.logged_in ? Color.Green : Color.SecondaryText,
                },
              },
            ]}
            actions={statusActions}
          />
          {status.pm_unread !== undefined && (
            <List.Item
              icon={Icon.Envelope}
              title="Unread Private Messages"
              accessories={[
                {
                  tag: {
                    value: String(status.pm_unread),
                    color: status.pm_unread > 0 ? Color.Blue : Color.SecondaryText,
                  },
                },
              ]}
              actions={statusActions}
            />
          )}
          <List.Item
            icon={Icon.Key}
            title="Active Cookie Source"
            subtitle={status.cookie_source_label}
            accessories={[
              {
                tag: {
                  value: `${status.cookie_names.length} cookie(s)`,
                  color: status.has_auth_cookies ? Color.Green : Color.SecondaryText,
                },
              },
            ]}
            actions={statusActions}
          />
          <List.Item
            icon={Icon.Lock}
            title="Detected Cookies (Names Only)"
            subtitle={status.cookie_names.length > 0 ? status.cookie_names.join(", ") : "None"}
            accessories={[
              {
                tag: {
                  value: status.has_auth_cookies ? "bb_session OK" : "No bb_session",
                  color: status.has_auth_cookies ? Color.Green : Color.Orange,
                },
              },
              {
                tag: {
                  value: status.has_cf_clearance ? "cf_clearance OK" : "No cf_clearance",
                  color: status.has_cf_clearance ? Color.Blue : Color.SecondaryText,
                },
              },
            ]}
            actions={statusActions}
          />
          <List.Item
            icon={Icon.Shield}
            title="CSRF Form Token"
            accessories={[
              {
                tag: {
                  value: status.has_form_token ? "Available" : "Unavailable",
                  color: status.has_form_token ? Color.Green : Color.SecondaryText,
                },
              },
            ]}
            actions={statusActions}
          />
          {status.warning && (
            <List.Item
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              title="Verification Warning"
              subtitle={status.warning}
              actions={statusActions}
            />
          )}
        </List.Section>
        <List.Section title="Transport & Storage">
          <List.Item
            icon={Icon.Globe}
            title="RuTracker Site Origin"
            subtitle={status.site_origin}
            actions={statusActions}
          />
          <List.Item
            icon={Icon.Network}
            title="HTTP/HTTPS Proxy"
            subtitle={status.proxy_display || "Direct Connection (No Proxy)"}
            accessories={[
              {
                tag: {
                  value: status.proxy_display ? "Proxied" : "Direct",
                  color: status.proxy_display ? Color.Blue : Color.SecondaryText,
                },
              },
            ]}
            actions={statusActions}
          />
          <List.Item
            icon={Icon.Folder}
            title="Torrent Download Folder"
            subtitle={status.download_directory}
            actions={statusActions}
          />
          <List.Item
            icon={Icon.Desktop}
            title="Active User-Agent"
            subtitle={status.user_agent}
            actions={statusActions}
          />
        </List.Section>
      </>
    );
  }

  return (
    <List
      isLoading={effectiveLoading}
      filtering={true}
      searchBarPlaceholder={`Filter ${SECTION_LABELS[section].toLowerCase()}...`}
      searchBarAccessory={
        <List.Dropdown tooltip="Select Hub Section" value={section} onChange={(val) => setSection(val as HubSection)}>
          <List.Dropdown.Section title="Personal">
            <List.Dropdown.Item title="Bookmarks" value="bookmarks" icon={Icon.Bookmark} />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Private Messages">
            <List.Dropdown.Item title="Inbox" value="inbox" icon={Icon.Envelope} />
            <List.Dropdown.Item title="Sent" value="sentbox" icon={Icon.ArrowUpCircle} />
            <List.Dropdown.Item title="Outbox" value="outbox" icon={Icon.Clock} />
            <List.Dropdown.Item title="Saved" value="savebox" icon={Icon.Star} />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Configuration">
            <List.Dropdown.Item title="Session & Proxy Status" value="session" icon={Icon.Key} />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {renderContent()}
    </List>
  );
}
