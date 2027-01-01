import fs from "fs";
import path from "path";
import {
  DEFAULT_CHROME_PROFILE_ID,
  defaultChromeProfilePath,
  defaultChromeStatePath,
  NO_BOOKMARKS_MESSAGE,
} from "../constants";
import { getPreferenceValues } from "@raycast/api";
import { Preferences } from "../interfaces";
import { BookmarkDirectory, HistoryEntry, RawBookmarks } from "../interfaces";
import { isPermissionError } from "./permissions";

type ChromeFile = "History" | "Bookmarks" | "AccountBookmarks";
const userLibraryDirectoryPath = () => {
  if (!process.env.HOME) {
    throw new Error("$HOME environment variable is not set.");
  }

  return path.join(process.env.HOME, "Library");
};
const getChromeFilePath = (fileName: ChromeFile, profile?: string) => {
  const { profilePath } = getPreferenceValues<Preferences>();
  let resolvedProfilePath;
  if (profilePath) {
    resolvedProfilePath = path.join(profilePath, fileName);
  } else {
    resolvedProfilePath = path.join(
      userLibraryDirectoryPath(),
      ...defaultChromeProfilePath,
      profile ?? DEFAULT_CHROME_PROFILE_ID,
      fileName,
    );
  }

  return resolvedProfilePath;
};

export const getHistoryDbPath = (profile?: string) => getChromeFilePath("History", profile);

export const getLocalStatePath = () => path.join(userLibraryDirectoryPath(), ...defaultChromeStatePath);

/**
 * Without Full Disk Access the profile list is unreadable, so a missing file may only mean the wrong profile.
 * Returns the error if that's the case.
 */
export const getProfilesPermissionError = () => {
  if (getPreferenceValues<Preferences>().profilePath) return;
  try {
    fs.accessSync(getLocalStatePath(), fs.constants.R_OK);
  } catch (error) {
    if (isPermissionError(error)) return error;
  }
};

const getBookmarksFilePath = (profile?: string) => getChromeFilePath("Bookmarks", profile);
const getAccountBookmarksFilePath = (profile?: string) => getChromeFilePath("AccountBookmarks", profile);

function extractBookmarkFromBookmarkDirectory(bookmarkDirectory: BookmarkDirectory): HistoryEntry[] {
  const bookmarks: HistoryEntry[] = [];

  if (bookmarkDirectory.type === "folder") {
    bookmarkDirectory.children.forEach((child) => {
      bookmarks.push(...extractBookmarkFromBookmarkDirectory(child));
    });
  } else if (bookmarkDirectory.type === "url" && bookmarkDirectory.url) {
    bookmarks.push({
      id: bookmarkDirectory.id,
      url: bookmarkDirectory.url,
      title: bookmarkDirectory.name,
      lastVisited: new Date(bookmarkDirectory.date_added),
    });
  }
  return bookmarks;
}

const extractBookmarks = (rawBookmarks: RawBookmarks): HistoryEntry[] => {
  const bookmarks: HistoryEntry[] = [];
  Object.keys(rawBookmarks.roots).forEach((rootKey) => {
    const rootLevelBookmarkFolders = rawBookmarks.roots[rootKey];
    const bookmarkEntries = extractBookmarkFromBookmarkDirectory(rootLevelBookmarkFolders);
    bookmarks.push(...bookmarkEntries);
  });
  return bookmarks;
};

export const getBookmarks = async (profile?: string): Promise<HistoryEntry[]> => {
  const accountBookmarksFilePath = getAccountBookmarksFilePath(profile);
  if (fs.existsSync(accountBookmarksFilePath)) {
    try {
      const fileBuffer = await fs.promises.readFile(accountBookmarksFilePath, { encoding: "utf-8" });
      const bookmarks = extractBookmarks(JSON.parse(fileBuffer));
      if (bookmarks.length > 0) {
        return bookmarks;
      }
    } catch (error) {
      if (isPermissionError(error)) throw error;
      // Fall back to the legacy Bookmarks file below.
    }
  }

  const bookmarksFilePath = getBookmarksFilePath(profile);
  if (!fs.existsSync(bookmarksFilePath)) {
    const permissionError = getProfilesPermissionError();
    if (permissionError) throw permissionError;
    throw new Error(NO_BOOKMARKS_MESSAGE);
  }

  const fileBuffer = await fs.promises.readFile(bookmarksFilePath, { encoding: "utf-8" });
  return extractBookmarks(JSON.parse(fileBuffer));
};

export const getDefaultProfileID = () => {
  try {
    const path = getLocalStatePath();
    const chromeState = fs.readFileSync(path, "utf-8");
    const profiles = JSON.parse(chromeState).profile.info_cache;
    return Object.keys(profiles)[0];
  } catch {
    return "Default";
  }
};
