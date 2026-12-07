import { existsSync, promises } from "fs";
import { ReactNode, useCallback, useEffect, useState } from "react";
import { validateAppIsInstalled } from "../actions";
import { NoBookmarksError, NotInstalledError, UnknownError } from "../components";
import { BookmarkDirectory, HistoryEntry, RawBookmarks, SearchResult } from "../types/interfaces";
import { geNotInstalledMessage, getNoBookmarksMessage } from "../utils/messageUtils";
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

const extractBookmarks = (rawBookmarks: RawBookmarks): HistoryEntry[] => {
  const bookmarks: HistoryEntry[] = [];
  if (!rawBookmarks?.roots) return bookmarks;
  Object.keys(rawBookmarks.roots).forEach((rootKey) => {
    const rootLevelBookmarkFolders = rawBookmarks.roots[rootKey];
    const bookmarkEntries = extractBookmarkFromBookmarkDirectory(rootLevelBookmarkFolders);
    bookmarks.push(...bookmarkEntries);
  });
  return bookmarks;
};

const getBookmarks = async (profile?: string): Promise<HistoryEntry[]> => {
  await validateAppIsInstalled();

  const bookmarksFilePath = getBookmarksFilePath(profile);
  if (!existsSync(bookmarksFilePath)) {
    throw new Error(getNoBookmarksMessage());
  }

  const fileBuffer = await promises.readFile(bookmarksFilePath, { encoding: "utf-8" });
  return extractBookmarks(JSON.parse(fileBuffer));
};

export function useBookmarkSearch(query?: string): SearchResult<HistoryEntry> {
  const [data, setData] = useState<HistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [profile, setProfile] = useState<string>();
  const [errorView, setErrorView] = useState<ReactNode>();

  const revalidate = useCallback((profileId: string) => {
    setProfile(profileId);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getBookmarks(profile)
      .then((bookmarks) => {
        if (cancelled) return;
        const q = (query ?? "").toLowerCase();
        setData(
          q
            ? bookmarks.filter(
                (bookmark) => bookmark.title.toLowerCase().includes(q) || bookmark.url.toLowerCase().includes(q),
              )
            : bookmarks,
        );
        setErrorView(undefined);
        setIsLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof Error && e.message === geNotInstalledMessage()) {
          setErrorView(<NotInstalledError />);
        } else if (e instanceof Error && e.message === getNoBookmarksMessage()) {
          setErrorView(<NoBookmarksError />);
        } else {
          console.error(e);
          setErrorView(<UnknownError />);
        }
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profile, query]);

  return { errorView, isLoading, data, revalidate };
}
