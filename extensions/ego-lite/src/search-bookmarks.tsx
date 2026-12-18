import { Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";

import { BrowserItem } from "./components/browser-item";
import { filterBookmarks, loadBookmarks } from "./lib/bookmarks";
import { faviconForUrl, loadFaviconIndex } from "./lib/favicons";
import { activeProfilePath } from "./lib/profile";

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, value]);

  return debounced;
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText, 200);
  const { data: bookmarks = [], isLoading, error } = usePromise(loadBookmarks, []);
  const filteredBookmarks = useMemo(() => filterBookmarks(bookmarks, debouncedSearch), [bookmarks, debouncedSearch]);
  const faviconUrls = useMemo(() => bookmarks.map((bookmark) => bookmark.url), [bookmarks]);
  const { data: faviconIndex } = usePromise(
    async (urls: string[]) => loadFaviconIndex(await activeProfilePath("Favicons"), urls),
    [faviconUrls],
    { execute: faviconUrls.length > 0 },
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search bookmarks..."
      searchText={searchText}
      onSearchTextChange={setSearchText}
    >
      {error ? (
        <List.EmptyView title="Could Not Read Bookmarks" description={error.message} icon={Icon.XMarkCircle} />
      ) : filteredBookmarks.length === 0 ? (
        <List.EmptyView
          title={bookmarks.length === 0 ? "No Ego Lite Bookmarks" : "No Matching Bookmarks"}
          description={
            bookmarks.length === 0
              ? "Add a bookmark in Ego Lite, then reopen this command."
              : "Try a different title, URL, or folder name."
          }
          icon={Icon.Bookmark}
        />
      ) : (
        filteredBookmarks.map((bookmark, index) => (
          <BrowserItem
            key={`${bookmark.id}-${index}`}
            title={bookmark.title}
            url={bookmark.url}
            icon={faviconIndex ? faviconForUrl(faviconIndex, bookmark.url) : undefined}
            path={bookmark.path}
          />
        ))
      )}
    </List>
  );
}
