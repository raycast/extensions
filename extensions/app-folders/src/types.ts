/**
 * Core data models used by the App Folders extension.
 */

export type FolderItemType = "app" | "url" | "folder" | "file";

export type FolderSortOrder = "manual" | "mostUsed" | "recent" | "alphabetical";

export type FolderViewMode = "grid" | "list";

// Individual application, URL, file, or Finder/File Explorer folder item
export interface AppItem {
  id: string; // Unique ID (absolute file path, Windows shell target, or URL)
  name: string; // Display name of the item (e.g. "Slack", "Safari", "GitHub")
  path: string; // Absolute path on macOS/Windows, Windows shell:AppsFolder ID, or URL
  type?: FolderItemType; // Item kind (defaults to "app" for backward compatibility)
  windowsAppId?: string; // Optional Windows Store/UWP App ID returned by getApplications()
  customIcon?: string; // Optional custom image path overriding the default item icon
  keywords?: string[]; // Search keywords
  launchCount?: number; // Total launch count
  lastLaunchedAt?: number; // Timestamp of last launch
  excludeFromLaunchAll?: boolean;
  openWithApp?: string;
}

// App folder container
export interface Folder {
  id: string; // Unique ID (UUID based on timestamp)
  name: string; // Folder name (e.g. "Utilities", "Design")
  icon?: string; // Optional custom image file path or built-in asset
  emoji?: string; // Optional emoji prefix shown before the folder title
  previewStyle?: "auto" | "plain"; // 'auto': translucent 2x2 squircle box, 'plain': classic macOS folder
  sortBy?: FolderSortOrder; // Display order inside the folder (defaults to 'manual')
  viewMode?: FolderViewMode;
  slot?: number; // Optional shortcut slot number (1 to 5)
  apps: AppItem[]; // List of items inside the folder
  createdAt: number; // Creation timestamp
}
