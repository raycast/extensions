import { homedir } from "os";
import { promisify } from "util";

import { useCachedPromise } from "@raycast/utils";
import { bplistParser, readFile } from "simple-plist";
import { useMemo } from "react";

import { BROWSERS_BUNDLE_ID } from "./useAvailableBrowsers";

const PLIST_PATH = `${homedir()}/Library/Safari/Bookmarks.plist`;
const SAFARI_BOOKMARKS_MAX_OBJECT_COUNT = 250_000;

const readPlist = promisify(readFile);
const safariBplistParser = bplistParser as typeof bplistParser & { maxObjectCount: number };
safariBplistParser.maxObjectCount = SAFARI_BOOKMARKS_MAX_OBJECT_COUNT;

export type BookmarkFolder = {
  WebBookmarkUUID: string;
  Title: string;
  Children?: (BookmarkFolder | BookmarkItem)[];
  WebBookmarkType: "WebBookmarkTypeList";
};

export type BookmarkItem = {
  WebBookmarkUUID: string;
  ReadingListNonSync: {
    Title?: string;
  };
  URLString: string;
  WebBookmarkType: "WebBookmarkTypeLeaf";
  URIDictionary: {
    title: string;
  };
  imageURL?: string;
};

export type ReadingList = {
  WebBookmarkUUID: string;
  Title: string;
  WebBookmarkType: "WebBookmarkTypeList";
  Children?: ReadingListItem[];
};

export type ReadingListItem = BookmarkItem & {
  ReadingList: {
    DateAdded: string;
    DateLastViewed?: string;
    PreviewText: string;
  };
};

function getTitle(title: string, hierarchy = "") {
  let formattedTitle = title;
  if (title === "com.apple.ReadingList") {
    formattedTitle = "Reading List";
  } else if (title === "BookmarksBar") {
    formattedTitle = "Favourites";
  } else if (title === "BookmarksMenu") {
    formattedTitle = "Bookmarks Menu";
  }

  return hierarchy === "" ? formattedTitle : `${hierarchy}/${title}`;
}

function getBookmarks(bookmark: BookmarkFolder | BookmarkItem, hierarchy = "") {
  const bookmarks = [];

  if (bookmark.WebBookmarkType === "WebBookmarkTypeList" && bookmark.Children && bookmark.Children.length > 0) {
    bookmark.Children.map((child) => {
      bookmarks.push(...getBookmarks(child, getTitle(bookmark.Title, hierarchy)));
    });
  }

  if (bookmark.WebBookmarkType === "WebBookmarkTypeLeaf") {
    bookmarks.push({
      id: bookmark.WebBookmarkUUID,
      title: bookmark.URIDictionary.title,
      url: bookmark.URLString,
      folder: hierarchy,
    });
  }

  return bookmarks;
}

type Folder = {
  id: string;
  icon: string;
  title: string;
};

function getFolders(bookmark: BookmarkFolder | BookmarkItem, hierarchy = ""): Folder[] {
  const folders: Folder[] = [];

  if (bookmark.WebBookmarkType === "WebBookmarkTypeList" && bookmark.Children && bookmark.Children.length > 0) {
    const title = getTitle(bookmark.Title, hierarchy);

    return [
      { title, id: bookmark.WebBookmarkUUID, icon: "safari.png" },
      ...(bookmark.Children?.map((child) => getFolders(child, title)) || []).flat(),
    ];
  }

  return folders;
}

export default function useSafariBookmarks(enabled: boolean) {
  // Only the flattened lists are cached: caching the whole plist would serialize every Reading List preview too.
  const { data, isLoading, mutate, error } = useCachedPromise(
    async (enabled) => {
      if (!enabled) {
        return;
      }

      const root = (await readPlist(PLIST_PATH)) as BookmarkFolder;
      return { bookmarks: getBookmarks(root), folders: getFolders(root) };
    },
    [enabled],
  );

  const bookmarks = useMemo(
    () => (data?.bookmarks ?? []).map((bookmark) => ({ ...bookmark, browser: BROWSERS_BUNDLE_ID.safari })),
    [data],
  );
  const folders = useMemo(
    () => (data?.folders ?? []).map((folder) => ({ ...folder, browser: BROWSERS_BUNDLE_ID.safari })),
    [data],
  );

  return {
    bookmarks,
    folders,
    isLoading,
    mutate,
    error,
  };
}
