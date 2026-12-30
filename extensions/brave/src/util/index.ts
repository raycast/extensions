import path from "path";
import { homedir } from "os";
import { isWindows, getWindowsUserDataPath, getChannelDirectory } from "./platform";
import { DEFAULT_BRAVE_PROFILE_ID } from "../constants";

const prefProfile = ["Application Support", "BraveSoftware", getChannelDirectory()];

const userLibraryDirectoryPath = () => {
  return path.join(homedir(), "Library");
};

export const getHistoryDbPath = (profile?: string) =>
  path.join(
    isWindows ? getWindowsUserDataPath() : path.join(userLibraryDirectoryPath(), ...prefProfile),
    profile ?? DEFAULT_BRAVE_PROFILE_ID,
    "History",
  );

export const getLocalStatePath = () =>
  path.join(
    isWindows ? getWindowsUserDataPath() : path.join(userLibraryDirectoryPath(), ...prefProfile),
    "Local State",
  );

export const getBookmarksFilePath = (profile?: string) =>
  path.join(
    isWindows ? getWindowsUserDataPath() : path.join(userLibraryDirectoryPath(), ...prefProfile),
    profile ?? DEFAULT_BRAVE_PROFILE_ID,
    "Bookmarks",
  );
