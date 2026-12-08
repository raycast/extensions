import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { mippedClient } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { useScopedRequestState, useSessionVersion } from "../lib/hooks";
import { formatDisplayDate, modShortcut, truncateText } from "../lib/markdown";
import type { ForumPageData, ThreadSummary } from "../lib/types";
import { ExtensionActionSection } from "./CommonActions";
import { CreateThreadForm, JumpToPageForm } from "./ThreadForms";
import { ThreadReaderView } from "./ThreadReaderView";
import { UserProfileView } from "./UserProfileView";

interface ForumThreadsViewProps {
  forumRef: string | number;
  forumTitleHint: string;
}

export function ForumThreadsView({ forumRef, forumTitleHint }: ForumThreadsViewProps) {
  const [page, setPage] = useState(1);
  const [filterValue, setFilterValue] = useState<string>("sort:last_post_date");
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${String(forumRef)}|${page}|${filterValue}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      ref: string | number,
      pg: number,
      flt: string,
      ver: number,
    ): Promise<{ key: string; forum: ForumPageData }> => {
      const key = `${String(ref)}|${pg}|${flt}|${ver}`;
      activeFetchKeyRef.current = key;
      const order = flt.startsWith("sort:") ? flt.slice(5) : undefined;
      const prefixId = flt.startsWith("prefix:") ? Number(flt.slice(7)) : undefined;
      const forum = await mippedClient.getForumPage({
        forum: ref,
        page: pg,
        order,
        prefixId,
        signal: abortable.current?.signal,
      });
      return { key, forum };
    },
    [forumRef, page, filterValue, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Forum Threads",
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
  const forumData = activeData?.forum;
  const subforums = forumData?.subforums ?? [];
  const prefixes = forumData?.prefixes ?? [];
  const threads = forumData?.threads ?? [];
  const pinnedThreads = threads.filter((t) => t.pinned);
  const normalThreads = threads.filter((t) => !t.pinned);
  const totalPages = forumData?.total_pages ?? 1;
  const title = forumData?.forum_title || forumTitleHint;
  const effectiveLoading = isKeyLoading(true);

  async function handleToggleWatchForum() {
    if (!forumData) return;
    const stop = forumData.is_watched;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: stop ? "Unwatching Forum..." : "Watching Forum...",
      });
      await mippedClient.watchTarget("forum", forumData.url || forumRef, stop);
      toast.style = Toast.Style.Success;
      toast.title = stop ? "Forum Unwatched" : "Watching Forum";
      revalidate();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  function renderForumActions() {
    return (
      <>
        <ActionPanel.Section title="Forum">
          <Action.Push
            title="New Thread"
            icon={Icon.NewDocument}
            shortcut={modShortcut(["shift"], "n")}
            target={
              <CreateThreadForm
                forumRef={forumData?.url || forumRef}
                forumTitle={title}
                prefixes={prefixes}
                onCreated={() => {
                  setPage(1);
                  revalidate();
                }}
              />
            }
          />
          {forumData && (
            <Action
              title={forumData.is_watched ? "Unwatch Forum" : "Watch Forum"}
              icon={forumData.is_watched ? Icon.EyeDisabled : Icon.Bell}
              shortcut={modShortcut(["shift"], "w")}
              onAction={() => void handleToggleWatchForum()}
            />
          )}
          {forumData?.url && <Action.OpenInBrowser title="Open Forum in Browser" url={forumData.url} />}
        </ActionPanel.Section>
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
          {totalPages > 1 && (
            <Action.Push
              title="Jump to Page"
              icon={Icon.Hashtag}
              shortcut={modShortcut(["shift"], "g")}
              target={
                <JumpToPageForm currentPage={page} totalPages={totalPages} onJump={(target) => setPage(target)} />
              }
            />
          )}
        </ActionPanel.Section>
        <ExtensionActionSection onRefresh={revalidate} />
      </>
    );
  }

  function renderThreadItem(thread: ThreadSummary, idx: number, sectionTag: string) {
    const fullTitle = thread.prefix ? `[${thread.prefix}] ${thread.title}` : thread.title;
    const icon = thread.locked
      ? { source: Icon.Lock, tintColor: Color.SecondaryText }
      : thread.pinned
        ? { source: Icon.Pin, tintColor: Color.Orange }
        : thread.unread
          ? { source: Icon.Dot, tintColor: Color.Blue }
          : Icon.TextDocument;

    const accessories: List.Item.Accessory[] = [];
    if (thread.replies) accessories.push({ tag: { value: `${thread.replies} replies`, color: Color.SecondaryText } });
    if (thread.last_page > 1) accessories.push({ text: `${thread.last_page}p` });
    if (thread.last_post_at) accessories.push({ text: formatDisplayDate(thread.last_post_at) });

    return (
      <List.Item
        key={`${sectionTag}-${thread.thread_id}-${idx}`}
        icon={icon}
        title={truncateText(fullTitle, 84).text}
        subtitle={thread.author ? `by ${thread.author}` : undefined}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Thread">
              <Action.Push
                title="Read Thread"
                icon={Icon.Book}
                target={<ThreadReaderView threadRef={thread.url} titleHint={thread.title} />}
              />
              <Action.OpenInBrowser title="Open Thread in Browser" url={thread.url} />
              {thread.last_page > 1 && (
                <Action.Push
                  title={`Jump to Last Page (${thread.last_page})`}
                  icon={Icon.ArrowRightCircle}
                  shortcut={modShortcut(["shift"], "l")}
                  target={
                    <ThreadReaderView threadRef={thread.url} initialPage={thread.last_page} titleHint={thread.title} />
                  }
                />
              )}
              {thread.author_id && (
                <Action.Push
                  title="Inspect Author Profile"
                  icon={Icon.Person}
                  shortcut={modShortcut(["shift"], "u")}
                  target={<UserProfileView userRef={thread.author_id} usernameHint={thread.author} />}
                />
              )}
              <Action.CopyToClipboard
                title="Copy Thread URL"
                content={thread.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel.Section>
            {renderForumActions()}
          </ActionPanel>
        }
      />
    );
  }

  const hasContent = subforums.length > 0 || threads.length > 0;

  return (
    <List
      isLoading={effectiveLoading}
      navigationTitle={`${truncateText(title, 44).text} (Page ${page}/${totalPages})`}
      searchBarPlaceholder="Filter threads or subforums..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Sort or Filter by Prefix"
          value={filterValue}
          onChange={(val) => {
            setFilterValue(val);
            setPage(1);
          }}
        >
          <List.Dropdown.Section title="Sort Order">
            <List.Dropdown.Item title="Latest Activity" value="sort:last_post_date" />
            <List.Dropdown.Item title="Newest Threads" value="sort:post_date" />
            <List.Dropdown.Item title="Most Replies" value="sort:reply_count" />
            <List.Dropdown.Item title="Most Views" value="sort:view_count" />
            <List.Dropdown.Item title="Most Reactions" value="sort:first_post_reaction_score" />
          </List.Dropdown.Section>
          {prefixes.length > 0 && (
            <List.Dropdown.Section title="Filter by Prefix">
              {prefixes.map((pref, idx) => (
                <List.Dropdown.Item
                  key={`pfx-${pref.id}-${idx}`}
                  title={`Prefix: ${pref.title}`}
                  value={`prefix:${pref.id}`}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {activeError && !hasContent ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : !hasContent && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Threads Found"
          description="No threads matched the current forum filter or page."
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {subforums.length > 0 && (
            <List.Section title="Subforums" subtitle={`${subforums.length}`}>
              {subforums.map((sub, idx) => (
                <List.Item
                  key={`subforum-${sub.node_id}-${idx}`}
                  icon={{ source: Icon.Folder, tintColor: Color.Orange }}
                  title={sub.title}
                  subtitle={sub.threads ? `${sub.threads} threads` : undefined}
                  accessories={sub.messages ? [{ text: `${sub.messages} posts` }] : undefined}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Subforum">
                        <Action.Push
                          title="Open Subforum"
                          icon={Icon.Folder}
                          target={<ForumThreadsView forumRef={sub.url} forumTitleHint={sub.title} />}
                        />
                        <Action.OpenInBrowser title="Open Subforum in Browser" url={sub.url} />
                        <Action.CopyToClipboard
                          title="Copy Subforum URL"
                          content={sub.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      {renderForumActions()}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
          {pinnedThreads.length > 0 && (
            <List.Section title="Pinned Threads" subtitle={`${pinnedThreads.length}`}>
              {pinnedThreads.map((t, idx) => renderThreadItem(t, idx, "pinned"))}
            </List.Section>
          )}
          {normalThreads.length > 0 && (
            <List.Section
              title="Threads"
              subtitle={`Page ${page} of ${totalPages}${forumData?.is_watched ? " · Watching" : ""}`}
            >
              {normalThreads.map((t, idx) => renderThreadItem(t, idx, "thread"))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
