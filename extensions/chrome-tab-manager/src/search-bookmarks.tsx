import { Action, ActionPanel, closeMainWindow, Icon, Keyboard, List, popToRoot } from "@raycast/api";
import { getFavicon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { Bookmark, FULL_DISK_ACCESS_URL, listBookmarks, openInProfile } from "./lib/bookmarks";
import { activateTab, listTabs } from "./lib/chrome";
import { hostname, matches } from "./lib/text";

// 3,000 件でも一度に描くと重くなるので、絞り込み結果の先頭だけ出す
const MAX_ITEMS = 300;

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(listBookmarks, [], {
    failureToastOptions: { title: "Failed to load bookmarks" },
  });
  const bookmarks = data?.bookmarks ?? [];
  const showProfile = (data?.profileCount ?? 0) > 1;
  const limited = data?.limited ?? false;

  // 許可したあと Reload で読み直せば、全プロファイルが出る
  const allowAction = (
    <Action.Open
      title="Allow All Chrome Profiles"
      icon={Icon.Lock}
      target={FULL_DISK_ACCESS_URL}
      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
    />
  );
  const [query, setQuery] = useState("");

  const filtered = bookmarks.filter((b) => matches(query, b.title, b.url, b.folder));
  const visible = filtered.slice(0, MAX_ITEMS);

  async function onOpen(bookmark: Bookmark) {
    try {
      // もう開いているタブがあれば、新しく開かずにそこへ切り替える
      const { tabs } = await listTabs().catch(() => ({ tabs: [] }));
      const existing = tabs.find((tab) => tab.url === bookmark.url);
      if (existing) await activateTab(existing.id);
      else await openInProfile(bookmark.url, bookmark.profileDir);
      await closeMainWindow();
      await popToRoot({ clearSearchBar: true });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to open bookmark" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search bookmarks..."
    >
      {!isLoading && error && bookmarks.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Failed to Load Bookmarks"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {allowAction}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={bookmarks.length === 0 ? "No bookmarks" : "No matching bookmarks"}
        />
      )}
      {/* 案内を行にすると Enter が奪われるので、Section の見出しに出す */}
      <List.Section
        title={limited ? "Current Chrome Profile Only" : undefined}
        subtitle={[
          limited ? "⌘⇧A to allow all profiles" : undefined,
          filtered.length > MAX_ITEMS ? `Showing ${MAX_ITEMS} of ${filtered.length}` : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        {visible.map((bookmark) => (
          <List.Item
            key={bookmark.key}
            title={bookmark.title || bookmark.url}
            subtitle={hostname(bookmark.url)}
            icon={getFavicon(bookmark.url, { fallback: Icon.Bookmark })}
            accessories={[
              { text: bookmark.folder, icon: Icon.Folder },
              ...(showProfile ? [{ tag: bookmark.profileName }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action title="Open in Chrome" icon={Icon.Globe} onAction={() => onOpen(bookmark)} />
                <Action.CopyToClipboard title="Copy URL" content={bookmark.url} />
                <Action
                  title="Reload Bookmarks"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                {limited ? allowAction : null}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
