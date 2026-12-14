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
import { ExtensionActionSection } from "./components/CommonActions";
import { ForumTopicsView } from "./components/ForumTopicsView";
import { CreateQmsThreadForm, QmsDialogsView, QmsThreadView } from "./components/QmsViews";
import { SessionCookieForm } from "./components/SessionCookieForm";
import { JumpToPageForm } from "./components/TopicForms";
import { PostDetailView, TopicReaderView } from "./components/TopicReaderView";
import { UserProfileView } from "./components/UserProfileView";
import { fourPda } from "./lib/client";
import { clearLocalStorageCookies } from "./lib/cookies";
import { getErrorDescription } from "./lib/errors";
import { useScopedRequestState } from "./lib/hooks";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "./lib/markdown";
import type {
  FavoriteItem,
  InspectorFavItem,
  InspectorQmsItem,
  MentionItem,
  QmsContact,
  SessionStatusResult,
} from "./lib/types";
import { FORUM_BASE } from "./lib/urls";

type HubSection = "overview" | "favorites" | "favorites-unread" | "mentions" | "qms";

interface HubDataPayload {
  key: string;
  section: HubSection;
  status?: SessionStatusResult;
  favorites?: FavoriteItem[];
  unreadFavorites?: InspectorFavItem[];
  mentions?: MentionItem[];
  qmsContacts?: QmsContact[];
  qmsUnread?: InspectorQmsItem[];
  totalPages: number;
  hasNext: boolean;
}

export default function My4PdaCommand() {
  const [section, setSection] = useState<HubSection>("overview");
  const [page, setPage] = useState(1);
  const [showDetail, setShowDetail] = useState(true);
  const [sessionVersion, setSessionVersion] = useState(0);
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${section}|${page}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (activeSection: HubSection, pg: number, ver: number): Promise<HubDataPayload> => {
      const key = `${activeSection}|${pg}|${ver}`;
      activeFetchKeyRef.current = key;
      const signal = abortable.current?.signal;

      if (activeSection === "overview") {
        const status = await fourPda.getSessionStatus(true, signal);
        return { key, section: activeSection, status, totalPages: 1, hasNext: false };
      }

      if (activeSection === "favorites") {
        const res = await fourPda.getFavorites({ page: pg, unreadOnly: false, signal });
        return {
          key,
          section: activeSection,
          favorites: res.pageResult?.items ?? [],
          totalPages: res.pageResult?.total_pages ?? 1,
          hasNext: res.pageResult?.has_next ?? false,
        };
      }

      if (activeSection === "favorites-unread") {
        const res = await fourPda.getFavorites({ unreadOnly: true, signal });
        return {
          key,
          section: activeSection,
          unreadFavorites: res.unreadItems ?? [],
          totalPages: 1,
          hasNext: false,
        };
      }

      if (activeSection === "mentions") {
        const res = await fourPda.getMentions({ page: pg, unreadOnly: false, signal });
        return {
          key,
          section: activeSection,
          mentions: res.items,
          totalPages: res.total_pages,
          hasNext: res.has_next,
        };
      }

      const qms = await fourPda.getQmsContacts(signal);
      return {
        key,
        section: activeSection,
        qmsContacts: qms.contacts,
        qmsUnread: qms.unreadDialogs,
        totalPages: 1,
        hasNext: false,
      };
    },
    [section, page, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load My 4PDA",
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

  const triggerReload = () => {
    setSessionVersion((v) => v + 1);
  };

  async function handleRemoveFavorite(item: FavoriteItem) {
    const confirmed = await confirmAlert({
      title: "Remove from Favorites?",
      message: `Remove "${item.title}" from your 4PDA favorites?`,
      primaryAction: {
        title: "Remove Favorite",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Removing Favorite...",
      });
      const res = await fourPda.removeFavorite(item.fav_id);
      if (!res.ok) {
        throw new Error(res.error || "Could not remove favorite.");
      }
      toast.style = Toast.Style.Success;
      toast.title = "Removed from Favorites";
      toast.message = item.title;
      revalidate();
    } catch (err) {
      const info = getErrorDescription(err);
      await showFailureToast(err, { title: info.title });
    }
  }

  async function handleClearSavedSession() {
    const confirmed = await confirmAlert({
      title: "Clear Saved Session Cookies?",
      message: "Remove cookies stored in Raycast encrypted LocalStorage?",
      primaryAction: {
        title: "Clear Cookies",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      await clearLocalStorageCookies();
      await showToast({
        style: Toast.Style.Success,
        title: "Saved Cookies Cleared",
      });
      triggerReload();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Clear Cookies" });
    }
  }

  const isMentionsWithItems = section === "mentions" && (activeData?.mentions?.length ?? 0) > 0;

  return (
    <List
      isLoading={effectiveLoading}
      isShowingDetail={showDetail && isMentionsWithItems}
      searchBarPlaceholder={
        section === "overview"
          ? "Filter session overview and shortcuts..."
          : section === "qms"
            ? "Filter QMS contacts and unread dialogs..."
            : `Filter ${section.replace("-", " ")}...`
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="My 4PDA Section"
          value={section}
          onChange={(val) => {
            setSection(val as HubSection);
            setPage(1);
          }}
        >
          <List.Dropdown.Item title="Overview & Session" value="overview" icon={Icon.PersonCircle} />
          <List.Dropdown.Item title="Favorites (All)" value="favorites" icon={Icon.Bookmark} />
          <List.Dropdown.Item title="Favorites (Unread)" value="favorites-unread" icon={Icon.Dot} />
          <List.Dropdown.Item title="Mentions" value="mentions" icon={Icon.AtSymbol} />
          <List.Dropdown.Item title="QMS Private Messages" value="qms" icon={Icon.Envelope} />
        </List.Dropdown>
      }
    >
      {activeError && !activeData ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                onSessionChanged={triggerReload}
                primaryRefresh={!getErrorDescription(activeError).needsAuth}
                promoteAuthSetup={getErrorDescription(activeError).needsAuth}
                webUrl={`${FORUM_BASE}?act=fav`}
              />
            </ActionPanel>
          }
        />
      ) : section === "overview" && activeData?.status ? (
        (() => {
          const st = activeData.status;
          const statusTitle = st.logged_in
            ? st.username
              ? `Signed in as ${st.username}`
              : `Signed in (Member #${st.member_id ?? "?"})`
            : st.has_auth_cookies
              ? "Session Cookies Present (Unverified / Expired)"
              : "Guest Mode (Not Signed In)";

          return (
            <>
              <List.Section title="Session Status" subtitle={st.cookie_source_label}>
                <List.Item
                  title={statusTitle}
                  subtitle={st.group || st.cookie_warning || "Public browsing works without sign-in"}
                  icon={
                    st.logged_in
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : { source: Icon.PersonCircle, tintColor: Color.SecondaryText }
                  }
                  accessories={[
                    ...(st.has_cf_clearance ? [{ tag: { value: "cf_clearance", color: Color.Blue } }] : []),
                    { tag: `${st.cookie_names.length} cookies` },
                  ]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Session">
                        <Action.Push
                          title="Configure Session Cookies"
                          icon={Icon.Key}
                          target={<SessionCookieForm onSaved={triggerReload} />}
                        />
                        {st.logged_in && st.member_id ? (
                          <Action.Push
                            title="Inspect My Profile"
                            icon={Icon.Person}
                            target={<UserProfileView userId={st.member_id} initialUsername={st.username} />}
                          />
                        ) : (
                          <Action
                            title="Open Extension Preferences"
                            icon={Icon.Gear}
                            onAction={openExtensionPreferences}
                          />
                        )}
                        <Action
                          title="Verify Session Now"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={triggerReload}
                        />
                        <Action.OpenInBrowser
                          title="Open 4PDA Website"
                          icon={Icon.Globe}
                          url={st.member_id ? `${FORUM_BASE}?showuser=${st.member_id}` : FORUM_BASE}
                        />
                        {st.logged_in && st.member_id && (
                          <Action
                            title="Open Extension Preferences"
                            icon={Icon.Gear}
                            onAction={openExtensionPreferences}
                          />
                        )}
                      </ActionPanel.Section>
                      {st.cookie_source === "local-storage" && (
                        <ActionPanel.Section title="Reset Session">
                          <Action
                            title="Clear Saved Session Cookies"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            onAction={handleClearSavedSession}
                          />
                        </ActionPanel.Section>
                      )}
                    </ActionPanel>
                  }
                />

                <List.Item
                  title="Active Cookie Names"
                  subtitle={
                    st.cookie_names.length > 0
                      ? st.cookie_names.join(", ")
                      : "None loaded — add cookies from any browser to unlock personal features"
                  }
                  icon={Icon.Lock}
                  accessories={[{ text: st.has_auth_key ? "CSRF Ready" : "Read-Only" }]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Session">
                        <Action.Push
                          title="Configure Session Cookies"
                          icon={Icon.Key}
                          target={<SessionCookieForm onSaved={triggerReload} />}
                        />
                        <Action
                          title="Open Extension Preferences"
                          icon={Icon.Gear}
                          onAction={openExtensionPreferences}
                        />
                        <Action
                          title="Verify Session Now"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={triggerReload}
                        />
                      </ActionPanel.Section>
                      {st.cookie_source === "local-storage" && (
                        <ActionPanel.Section title="Reset Session">
                          <Action
                            title="Clear Saved Session Cookies"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            onAction={handleClearSavedSession}
                          />
                        </ActionPanel.Section>
                      )}
                    </ActionPanel>
                  }
                />
              </List.Section>

              <List.Section title="Personal Hub">
                <List.Item
                  title="Favorites"
                  subtitle="Bookmarked 4PDA topics and forums"
                  icon={{ source: Icon.Bookmark, tintColor: Color.Blue }}
                  accessories={
                    st.unread_favorites_count !== undefined && st.unread_favorites_count > 0
                      ? [{ tag: { value: `${st.unread_favorites_count} unread`, color: Color.Orange } }]
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      <Action title="Open Favorites" icon={Icon.Bookmark} onAction={() => setSection("favorites")} />
                      <Action.OpenInBrowser title="Open Favorites in Browser" url={`${FORUM_BASE}?act=fav`} />
                      <Action
                        title="Open Unread Favorites"
                        icon={Icon.Dot}
                        onAction={() => setSection("favorites-unread")}
                      />
                      <ExtensionActionSection onRefresh={triggerReload} onSessionChanged={triggerReload} />
                    </ActionPanel>
                  }
                />

                <List.Item
                  title="Mentions"
                  subtitle="Forum posts quoting or mentioning you"
                  icon={{ source: Icon.AtSymbol, tintColor: Color.Blue }}
                  actions={
                    <ActionPanel>
                      <Action title="Open Mentions" icon={Icon.AtSymbol} onAction={() => setSection("mentions")} />
                      <Action.OpenInBrowser title="Open Mentions in Browser" url={`${FORUM_BASE}?act=mentions`} />
                      <ExtensionActionSection onRefresh={triggerReload} onSessionChanged={triggerReload} />
                    </ActionPanel>
                  }
                />

                <List.Item
                  title="QMS Private Messages"
                  subtitle="Direct message contacts and conversations"
                  icon={{ source: Icon.Envelope, tintColor: Color.Blue }}
                  accessories={
                    st.unread_qms_dialogs_count !== undefined && st.unread_qms_dialogs_count > 0
                      ? [{ tag: { value: `${st.unread_qms_dialogs_count} unread`, color: Color.Orange } }]
                      : st.qms_unread !== undefined && st.qms_unread > 0
                        ? [{ tag: { value: `${st.qms_unread} unread`, color: Color.Orange } }]
                        : undefined
                  }
                  actions={
                    <ActionPanel>
                      <Action title="Open QMS Messages" icon={Icon.Envelope} onAction={() => setSection("qms")} />
                      <Action.OpenInBrowser title="Open QMS in Browser" url={`${FORUM_BASE}?act=qms`} />
                      <Action.Push
                        title="New QMS Conversation"
                        icon={Icon.NewDocument}
                        shortcut={modShortcut(["shift"], "n")}
                        target={<CreateQmsThreadForm onCreated={triggerReload} />}
                      />
                      <ExtensionActionSection onRefresh={triggerReload} onSessionChanged={triggerReload} />
                    </ActionPanel>
                  }
                />
              </List.Section>

              {st.unread_favorites && st.unread_favorites.length > 0 && (
                <List.Section
                  title="Unread Favorites"
                  subtitle={`${st.unread_favorites_count ?? st.unread_favorites.length} updated`}
                >
                  {st.unread_favorites.slice(0, 8).map((fav) => (
                    <List.Item
                      key={`uf-${fav.topic_id}`}
                      title={fav.title}
                      subtitle={`Last reply by ${fav.last_user}`}
                      icon={{ source: Icon.Dot, tintColor: Color.Orange }}
                      accessories={[{ text: `${formatCount(fav.msg_count)} posts` }]}
                      actions={
                        <ActionPanel>
                          <Action.Push
                            title="Open Topic"
                            icon={Icon.Book}
                            target={<TopicReaderView topicId={fav.topic_id} initialTitle={fav.title} />}
                          />
                          <Action.OpenInBrowser
                            title="Open Topic in Browser"
                            url={`${FORUM_BASE}?showtopic=${fav.topic_id}&view=getnewpost`}
                          />
                          <ExtensionActionSection onRefresh={triggerReload} onSessionChanged={triggerReload} />
                        </ActionPanel>
                      }
                    />
                  ))}
                </List.Section>
              )}

              {st.unread_qms_dialogs && st.unread_qms_dialogs.length > 0 && (
                <List.Section
                  title="Unread QMS Threads"
                  subtitle={`${st.unread_qms_dialogs_count ?? st.unread_qms_dialogs.length} unread`}
                >
                  {st.unread_qms_dialogs.slice(0, 8).map((dlg) => (
                    <List.Item
                      key={`uq-${dlg.dialog_id}`}
                      title={dlg.title}
                      subtitle={dlg.username}
                      icon={{ source: Icon.Envelope, tintColor: Color.Orange }}
                      accessories={[{ tag: { value: `${dlg.unread_count} unread`, color: Color.Orange } }]}
                      actions={
                        <ActionPanel>
                          <Action.Push
                            title="Open Conversation"
                            icon={Icon.Bubble}
                            target={
                              <QmsThreadView
                                threadId={dlg.dialog_id}
                                memberId={dlg.user_id}
                                initialTitle={dlg.title}
                                initialUsername={dlg.username}
                              />
                            }
                          />
                          <Action.OpenInBrowser
                            title="Open Thread in Browser"
                            url={`${FORUM_BASE}?act=qms&mid=${dlg.user_id}&t=${dlg.dialog_id}`}
                          />
                          <ExtensionActionSection onRefresh={triggerReload} onSessionChanged={triggerReload} />
                        </ActionPanel>
                      }
                    />
                  ))}
                </List.Section>
              )}
            </>
          );
        })()
      ) : section === "favorites" ? (
        (activeData?.favorites?.length ?? 0) === 0 && !effectiveLoading ? (
          <List.EmptyView
            icon={Icon.Bookmark}
            title="No Favorites Found"
            description="Your 4PDA favorites list is empty on this page."
            actions={
              <ActionPanel>
                <ExtensionActionSection
                  onRefresh={revalidate}
                  onSessionChanged={triggerReload}
                  primaryRefresh
                  webUrl={`${FORUM_BASE}?act=fav`}
                />
              </ActionPanel>
            }
          />
        ) : (
          <List.Section
            title="Favorites"
            subtitle={`Page ${page} of ${activeData?.totalPages ?? 1} · ${activeData?.favorites?.length ?? 0} items`}
          >
            {(activeData?.favorites ?? []).map((item) => (
              <List.Item
                key={item.fav_id}
                title={item.title}
                subtitle={item.last_post_author ? `Last by ${item.last_post_author}` : item.author}
                icon={
                  item.is_pinned
                    ? { source: Icon.Pin, tintColor: Color.Blue }
                    : item.has_unread
                      ? { source: Icon.Dot, tintColor: Color.Orange }
                      : item.forum_id
                        ? { source: Icon.Folder, tintColor: Color.SecondaryText }
                        : { source: Icon.Bookmark, tintColor: Color.SecondaryText }
                }
                accessories={[
                  ...(item.track_label ? [{ tag: item.track_label }] : []),
                  ...(item.last_post_date ? [{ text: formatDisplayDate(item.last_post_date) }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Open">
                      {item.topic_id ? (
                        <>
                          <Action.Push
                            title="Open Topic"
                            icon={Icon.Book}
                            target={<TopicReaderView topicId={item.topic_id} initialTitle={item.title} />}
                          />
                          <Action.OpenInBrowser title="Open in Browser" url={item.url} />
                        </>
                      ) : item.forum_id ? (
                        <>
                          <Action.Push
                            title="Open Forum"
                            icon={Icon.Folder}
                            target={<ForumTopicsView forumId={item.forum_id} initialTitle={item.title} />}
                          />
                          <Action.OpenInBrowser title="Open in Browser" url={item.url} />
                        </>
                      ) : (
                        <Action.OpenInBrowser title="Open in Browser" url={item.url} />
                      )}
                      <Action.CopyToClipboard
                        title="Copy URL"
                        content={item.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Navigation">
                      {activeData?.hasNext && (
                        <Action
                          title="Next Page"
                          icon={Icon.ArrowRight}
                          shortcut={modShortcut(["shift"], "arrowRight")}
                          onAction={() => setPage((p) => p + 1)}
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
                      {(activeData?.totalPages ?? 1) > 1 && (
                        <Action.Push
                          title="Jump to Page"
                          icon={Icon.ArrowRightCircle}
                          shortcut={modShortcut(["shift"], "g")}
                          target={
                            <JumpToPageForm
                              currentPage={page}
                              totalPages={activeData?.totalPages ?? 1}
                              onJump={setPage}
                            />
                          }
                        />
                      )}
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} onSessionChanged={triggerReload} webUrl={item.url} />
                    <ActionPanel.Section title="Manage">
                      <Action
                        title="Remove from Favorites"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => handleRemoveFavorite(item)}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        )
      ) : section === "favorites-unread" ? (
        (activeData?.unreadFavorites?.length ?? 0) === 0 && !effectiveLoading ? (
          <List.EmptyView
            icon={Icon.CheckCircle}
            title="All Caught Up"
            description="You have no unread updates in your 4PDA favorites."
            actions={
              <ActionPanel>
                <Action title="View All Favorites" icon={Icon.Bookmark} onAction={() => setSection("favorites")} />
                <ExtensionActionSection onRefresh={revalidate} onSessionChanged={triggerReload} />
              </ActionPanel>
            }
          />
        ) : (
          <List.Section title="Unread Favorites" subtitle={`${activeData?.unreadFavorites?.length ?? 0} topics`}>
            {(activeData?.unreadFavorites ?? []).map((fav) => (
              <List.Item
                key={fav.topic_id}
                title={fav.title}
                subtitle={`Last by ${fav.last_user}`}
                icon={
                  fav.is_important
                    ? { source: Icon.Pin, tintColor: Color.Orange }
                    : { source: Icon.Dot, tintColor: Color.Orange }
                }
                accessories={[{ text: `${formatCount(fav.msg_count)} posts` }]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Open Topic"
                      icon={Icon.Book}
                      target={<TopicReaderView topicId={fav.topic_id} initialTitle={fav.title} />}
                    />
                    <Action.OpenInBrowser
                      title="Open Unread Post in Browser"
                      url={`${FORUM_BASE}?showtopic=${fav.topic_id}&view=getnewpost`}
                    />
                    <Action.CopyToClipboard
                      title="Copy Topic URL"
                      content={`${FORUM_BASE}?showtopic=${fav.topic_id}`}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <ExtensionActionSection onRefresh={revalidate} onSessionChanged={triggerReload} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        )
      ) : section === "mentions" ? (
        (activeData?.mentions?.length ?? 0) === 0 && !effectiveLoading ? (
          <List.EmptyView
            icon={Icon.AtSymbol}
            title="No Mentions Found"
            description="No forum mentions were found on this page."
            actions={
              <ActionPanel>
                <ExtensionActionSection
                  onRefresh={revalidate}
                  onSessionChanged={triggerReload}
                  primaryRefresh
                  webUrl={`${FORUM_BASE}?act=mentions`}
                />
              </ActionPanel>
            }
          />
        ) : (
          <List.Section
            title="Mentions"
            subtitle={`Page ${page} of ${activeData?.totalPages ?? 1} · ${activeData?.mentions?.length ?? 0} items`}
          >
            {(activeData?.mentions ?? []).map((mention) => {
              const post = mention.post;
              const topicTitle = mention.topic_title || post.topic_title || `Post #${post.post_id}`;
              const snippet = truncateText(post.text.replace(/\s+/g, " ").trim(), 80).text;
              const detailMd = [
                `## ${escapeMarkdownText(topicTitle)}`,
                "",
                buildKeyValueTable([
                  ["From", escapeMarkdownText(post.author)],
                  ["Date", escapeMarkdownText(formatDisplayDate(post.date))],
                  ["Status", mention.is_read ? "Read" : "Unread"],
                ]),
                "",
                sanitizeMarkdownForRaycast(post.text),
              ].join("\n");

              return (
                <List.Item
                  key={post.post_id}
                  title={topicTitle}
                  subtitle={!showDetail ? `${post.author} · ${snippet}` : post.author}
                  icon={
                    mention.is_read
                      ? { source: Icon.AtSymbol, tintColor: Color.SecondaryText }
                      : { source: Icon.AtSymbol, tintColor: Color.Orange }
                  }
                  accessories={!mention.is_read ? [{ tag: { value: "Unread", color: Color.Orange } }] : undefined}
                  detail={<List.Item.Detail markdown={detailMd} />}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Mention">
                        {mention.topic_id || post.topic_id ? (
                          <Action.Push
                            title="Open Topic at Mention"
                            icon={Icon.Book}
                            target={
                              <TopicReaderView
                                topicId={(mention.topic_id ?? post.topic_id)!}
                                initialTitle={topicTitle}
                                initialPostId={post.post_id}
                              />
                            }
                          />
                        ) : (
                          <Action.Push
                            title="Read Full Post"
                            icon={Icon.Eye}
                            target={<PostDetailView post={post} topicId={0} topicTitle={topicTitle} />}
                          />
                        )}
                        <Action.OpenInBrowser title="Open Post in Browser" url={post.url} />
                        {post.author_id && (
                          <Action.Push
                            title="Inspect Author Profile"
                            icon={Icon.Person}
                            shortcut={modShortcut(["shift"], "u")}
                            target={<UserProfileView userId={post.author_id} initialUsername={post.author} />}
                          />
                        )}
                        <Action.CopyToClipboard
                          title="Copy Post URL"
                          content={post.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "d")}
                          onAction={() => setShowDetail((v) => !v)}
                        />
                      </ActionPanel.Section>
                      <ActionPanel.Section title="Navigation">
                        {activeData?.hasNext && (
                          <Action
                            title="Next Page"
                            icon={Icon.ArrowRight}
                            shortcut={modShortcut(["shift"], "arrowRight")}
                            onAction={() => setPage((p) => p + 1)}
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
                        {(activeData?.totalPages ?? 1) > 1 && (
                          <Action.Push
                            title="Jump to Page"
                            icon={Icon.ArrowRightCircle}
                            shortcut={modShortcut(["shift"], "g")}
                            target={
                              <JumpToPageForm
                                currentPage={page}
                                totalPages={activeData?.totalPages ?? 1}
                                onJump={setPage}
                              />
                            }
                          />
                        )}
                      </ActionPanel.Section>
                      <ExtensionActionSection
                        onRefresh={revalidate}
                        onSessionChanged={triggerReload}
                        webUrl={post.url}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        )
      ) : (activeData?.qmsContacts?.length ?? 0) === 0 &&
        (activeData?.qmsUnread?.length ?? 0) === 0 &&
        !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Envelope}
          title="No QMS Contacts Found"
          description="Start a new private QMS conversation or verify your session cookies."
          actions={
            <ActionPanel>
              <Action.Push
                title="New QMS Conversation"
                icon={Icon.NewDocument}
                target={<CreateQmsThreadForm onCreated={revalidate} />}
              />
              <ExtensionActionSection
                onRefresh={revalidate}
                onSessionChanged={triggerReload}
                webUrl={`${FORUM_BASE}?act=qms`}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {activeData?.qmsUnread && activeData.qmsUnread.length > 0 && (
            <List.Section title="Unread QMS Threads" subtitle={`${activeData.qmsUnread.length} unread`}>
              {activeData.qmsUnread.map((dlg) => (
                <List.Item
                  key={`unread-${dlg.dialog_id}`}
                  title={dlg.title}
                  subtitle={dlg.username}
                  icon={{ source: Icon.Envelope, tintColor: Color.Orange }}
                  accessories={[{ tag: { value: `${dlg.unread_count} unread`, color: Color.Orange } }]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Conversation">
                        <Action.Push
                          title="Open Conversation"
                          icon={Icon.Bubble}
                          target={
                            <QmsThreadView
                              threadId={dlg.dialog_id}
                              memberId={dlg.user_id}
                              initialTitle={dlg.title}
                              initialUsername={dlg.username}
                            />
                          }
                        />
                        <Action.OpenInBrowser
                          title="Open Thread in Browser"
                          url={`${FORUM_BASE}?act=qms&mid=${dlg.user_id}&t=${dlg.dialog_id}`}
                        />
                        <Action.Push
                          title="New QMS Conversation"
                          icon={Icon.NewDocument}
                          shortcut={modShortcut(["shift"], "n")}
                          target={<CreateQmsThreadForm onCreated={revalidate} />}
                        />
                      </ActionPanel.Section>
                      <ExtensionActionSection onRefresh={revalidate} onSessionChanged={triggerReload} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {activeData?.qmsContacts && activeData.qmsContacts.length > 0 && (
            <List.Section title="QMS Contacts" subtitle={`${activeData.qmsContacts.length} contacts`}>
              {activeData.qmsContacts.map((contact) => (
                <List.Item
                  key={contact.member_id}
                  title={contact.username}
                  subtitle={contact.member_id === 0 ? "4PDA System Notifications" : `User #${contact.member_id}`}
                  icon={
                    contact.unread_count > 0
                      ? { source: Icon.PersonCircle, tintColor: Color.Orange }
                      : { source: Icon.Person, tintColor: Color.Blue }
                  }
                  accessories={
                    contact.unread_count > 0
                      ? [{ tag: { value: `${contact.unread_count} unread`, color: Color.Orange } }]
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="QMS Contact">
                        <Action.Push
                          title="View Conversations"
                          icon={Icon.Bubble}
                          target={<QmsDialogsView memberId={contact.member_id} username={contact.username} />}
                        />
                        <Action.OpenInBrowser title="Open Contact in Browser" url={contact.url} />
                        {contact.member_id > 0 && (
                          <Action.Push
                            title="Inspect User Profile"
                            icon={Icon.Person}
                            shortcut={modShortcut(["shift"], "u")}
                            target={<UserProfileView userId={contact.member_id} initialUsername={contact.username} />}
                          />
                        )}
                        <Action.Push
                          title="New QMS Conversation"
                          icon={Icon.NewDocument}
                          shortcut={modShortcut(["shift"], "n")}
                          target={
                            <CreateQmsThreadForm
                              initialUsername={contact.member_id > 0 ? contact.username : undefined}
                              onCreated={revalidate}
                            />
                          }
                        />
                        <Action.CopyToClipboard
                          title="Copy QMS URL"
                          content={contact.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <ExtensionActionSection
                        onRefresh={revalidate}
                        onSessionChanged={triggerReload}
                        webUrl={contact.url}
                      />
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
