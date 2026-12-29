export type FormActionPreference =
  | "openObsidian"
  | "copyObsidianUrl"
  | "copyObsidianUrlAsMarkdown"
  | "openUrl"
  | "openUrlInCurrentWindow"
  | "copyUrl"
  | "copyUrlAsMarkdown"
  | "clearCache"
  | "fetchContent"
  | "refetchUrl"
  | "saveChanges";

export type DetailActionPreference =
  | FormActionPreference
  | "showDetails"
  | "toggleFavorite"
  | "moveFavoriteUp"
  | "moveFavoriteDown"
  | "editBookmark"
  | "markAsRead"
  | "deleteFile";

export type Preferences = ExtensionPreferences;
