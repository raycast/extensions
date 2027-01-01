export type UpdateSource = "sparkle" | "cask" | "mas";

export type AppUpdate = {
  name: string;
  currentVersion: string;
  latestVersion: string;
  source: UpdateSource;
  downloadUrl?: string;
  appPath?: string;
  bundleId?: string;
};

export type ToolStatus = {
  brew: boolean;
  mas: boolean;
};

/** The list every command shares, and when it last came from a full scan (ms since the epoch). */
export type StoredUpdates = {
  updates: AppUpdate[];
  checkedAt?: number;
};
