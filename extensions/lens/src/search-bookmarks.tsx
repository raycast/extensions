import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { CopyMarkdownLinkAction, ListErrorView, RefreshAction, SendToLensAction } from "./components/list";
import { loadLensBookmarks } from "./lib/cache";

export default function Command() {
  const [selectedSpace, setSelectedSpace] = useState<string>("all");
  const { data, isLoading, error, revalidate } = usePromise(loadLensBookmarks);
  const spaces = useMemo(() => data?.spaces ?? [], [data]);
  const allBookmarks = useMemo(() => data?.bookmarks ?? [], [data]);

  useEffect(() => {
    if (selectedSpace !== "all" && !spaces.some((space) => space.id === selectedSpace)) {
      setSelectedSpace("all");
    }
  }, [selectedSpace, spaces]);

  const spaceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const bookmark of allBookmarks) {
      counts.set(bookmark.spaceId, (counts.get(bookmark.spaceId) ?? 0) + 1);
    }
    return counts;
  }, [allBookmarks]);

  const filteredBookmarks = useMemo(() => {
    if (selectedSpace === "all") {
      return allBookmarks;
    }
    return allBookmarks.filter((bookmark) => bookmark.spaceId === selectedSpace);
  }, [allBookmarks, selectedSpace]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search synced Lens bookmarks..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Space" value={selectedSpace} onChange={setSelectedSpace}>
          <List.Dropdown.Item title={`All Spaces (${allBookmarks.length})`} value="all" />
          {spaces.map((space) => (
            <List.Dropdown.Item
              key={space.id}
              title={`${space.name} (${spaceCounts.get(space.id) ?? 0})`}
              value={space.id}
            />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <ListErrorView
          title="Could not read Lens bookmarks"
          description="Make sure Lens for Mac is installed with iCloud sync enabled and bookmarks-icloud.json is readable."
          onRetry={revalidate}
        />
      ) : filteredBookmarks.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Bookmark}
          title={allBookmarks.length > 0 ? "No bookmarks in this space" : "No bookmarks found"}
          description={
            allBookmarks.length > 0 ? "Select another space or All Spaces." : "No synced bookmarks match this filter."
          }
        />
      ) : (
        filteredBookmarks.map((bookmark) => (
          <List.Item
            key={bookmark.id}
            icon={getFavicon(bookmark.url, { fallback: Icon.Bookmark })}
            title={bookmark.title}
            subtitle={bookmark.url}
            accessories={[{ tag: bookmark.spaceName }, ...(bookmark.folderPath ? [{ text: bookmark.folderPath }] : [])]}
            keywords={[bookmark.spaceName, bookmark.folderPath, bookmark.url]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={bookmark.url} />
                <Action.CopyToClipboard
                  title="Copy URL"
                  content={bookmark.url}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
                <CopyMarkdownLinkAction title={bookmark.title} url={bookmark.url} />
                <SendToLensAction url={bookmark.url} title={bookmark.title} />
                <RefreshAction onRefresh={revalidate} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
