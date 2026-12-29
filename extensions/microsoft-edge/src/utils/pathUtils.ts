import path from "path";
import { DEFAULT_PROFILE_ID } from "../constants";
import { getApplicationName, getWindowsFolderName, getWindowsLocalAppDataPath, isWindows } from "./appUtils";

const userDataDirectoryPath = () => {
  if (isWindows) {
    return path.join(getWindowsLocalAppDataPath(), "Microsoft", getWindowsFolderName(), "User Data");
  }

  if (!process.env.HOME) {
    throw new Error("$HOME environment variable is not set.");
  }

  return path.join(process.env.HOME, "Library", "Application Support", getApplicationName());
};

export const getHistoryDbPath = (profile?: string) =>
  path.join(userDataDirectoryPath(), profile ?? DEFAULT_PROFILE_ID, "History");

/**
 * @returns Path to the Local State file which contains all the profile information
 */
export const getLocalStatePath = () => path.join(userDataDirectoryPath(), "Local State");

export const getBookmarksFilePath = (profile?: string) =>
  path.join(userDataDirectoryPath(), profile ?? DEFAULT_PROFILE_ID, "Bookmarks");

export const getCollectionsDbPath = (profile?: string) =>
  path.join(userDataDirectoryPath(), profile ?? DEFAULT_PROFILE_ID, "Collections", "collectionsSQLite");

/**
 *  @returns Path to the WorkspacesCache file, stored all info in a json format
 */
export const getWorkspacesCachePath = (profile?: string) =>
  path.join(userDataDirectoryPath(), profile ?? DEFAULT_PROFILE_ID, "Workspaces", "WorkspacesCache");
