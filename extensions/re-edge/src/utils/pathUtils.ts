import os from "os";
import path from "path";
import { DEFAULT_PROFILE_ID } from "../constants";
import { getEdgeChannelFolderName } from "./appUtils";

export const localAppDataPath = (): string => {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
};

export const getUserDataDir = (): string =>
  path.join(localAppDataPath(), "Microsoft", getEdgeChannelFolderName(), "User Data");

export const getLocalStatePath = (): string => path.join(getUserDataDir(), "Local State");

export const getHistoryDbPath = (profile?: string): string =>
  path.join(getUserDataDir(), profile ?? DEFAULT_PROFILE_ID, "History");

export const getBookmarksFilePath = (profile?: string): string =>
  path.join(getUserDataDir(), profile ?? DEFAULT_PROFILE_ID, "Bookmarks");

export const getCollectionsDbPath = (profile?: string): string =>
  path.join(getUserDataDir(), profile ?? DEFAULT_PROFILE_ID, "Collections", "collectionsSQLite");

export const getWorkspacesCachePath = (profile?: string): string =>
  path.join(getUserDataDir(), profile ?? DEFAULT_PROFILE_ID, "Workspaces", "WorkspacesCache");

export const getSessionsDir = (profile?: string): string =>
  path.join(getUserDataDir(), profile ?? DEFAULT_PROFILE_ID, "Sessions");
