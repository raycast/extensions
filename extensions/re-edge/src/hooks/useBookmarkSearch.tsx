import { existsSync, promises } from "fs";
import { usePromise } from "@raycast/utils";
import { validateAppIsInstalled } from "../actions";
import { NotInstalledError } from "../components";
import { BookmarkDirectory, HistoryEntry, RawBookmarks, SearchResult } from "../types/interfaces";
import { geNotInstalledMessage } from "../utils/messageUtils";
import { getBookmarksFilePath } from "../utils/pathUtils";

function extractBookmarkFromBookmarkDirectory(bookmarkDirectory: BookmarkDirectory | undefined): HistoryEntry[] {
  const bookmarks: HistoryEntry[] = [];
  if (!bookmarkDirectory) return bookmarks;

  if (bookmarkDirectory.type === "folder" && Array.isArray(bookmarkDirectory.children)) {
    bookmarkDirectory.children.forEach((child) => {
      bookmarks.push(...extractBookmarkFromBookmarkDirectory(child));
    });
  } else if (bookmarkDirectory.type === "url" && bookmarkDirectory.url) {
    bookmarks.push({
      id: bookmarkDirectory.id,
      url: bookmarkDirectory.url,
      title: bookmarkDirectory.name || bookmarkDirectory.url,
      lastVisited: bookmarkDirectory.date_added,
    });
  }
  return bookmarks;
}

function extractBookmarks(rawBookmarks: RawBookmarks): HistoryEntry[] {
  const bookmarks: HistoryEntry[] = [];
  if (!rawBookmarks?.roots) return bookmarks;
  Object.keys(rawBookmarks.roots).forEach((rootKey) => {
    const rootLevelBookmarkFolders = rawBookmarks.roots[rootKey];
    bookmarks.push(...extractBookmarkFromBookmarkDirectory(rootLevelBookmarkFolders));
  });
  return bookmarks;
}

async function fetchBookmarks(profile: string, query?: string): Promise<HistoryEntry[]> {
  await validateAppIsInstalled();

  const bookmarksFilePath = getBookmarksFilePath(profile);
  if (!existsSync(bookmarksFilePath)) {
    return [];
  }

  const fileBuffer = await promises.readFile(bookmarksFilePath, { encoding: "utf-8" });
  const all = extractBookmarks(JSON.parse(fileBuffer));
  const q = (query ?? "").trim().toLowerCase();
  return q
    ? all.filter((bookmark) => bookmark.title.toLowerCase().includes(q) || bookmark.url.toLowerCase().includes(q))
    : all;
}

export function useBookmarkSearch(profile: string, query?: string): SearchResult<HistoryEntry> {
  const { data, isLoading, error, revalidate } = usePromise(fetchBookmarks, [profile, query]);
  const errorView = error?.message === geNotInstalledMessage() ? <NotInstalledError /> : undefined;

  return {
    data: data ?? [],
    isLoading,
    error: errorView ? undefined : error,
    errorView,
    revalidate,
  };
}
