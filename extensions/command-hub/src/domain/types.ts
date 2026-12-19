/**
 * Domain model for Command Hub.
 *
 * This module is intentionally free of Raycast and Node imports so the model,
 * ordering rules and import/export validation can be tested in isolation.
 */

export const CONFIG_VERSION = 2 as const;
export const CONFIG_VERSIONS: readonly number[] = [1, 2];
export const MAX_SECTIONS = 100;
export const MAX_ITEMS = 5_000;
export const MAX_TITLE_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_KEYWORD_LENGTH = 60;
export const MAX_KEYWORDS = 40;
export const MAX_ICON_LENGTH = 200;

export type ItemType = "application" | "raycast-command" | "script-command" | "url" | "file";

export const ITEM_TYPES: readonly ItemType[] = ["application", "raycast-command", "script-command", "url", "file"];

export interface HubSection {
  /** Stable, opaque identifier. Never derived from the section title. */
  id: string;
  title: string;
  /** Icon key understood by the UI layer, e.g. "star" or "terminal". */
  icon: string;
  aliases: string[];
  /** Display order. Kept in sync by order helpers. */
  order: number;
}

export interface ApplicationTarget {
  /** Absolute path to the .app bundle at the time the item was created. */
  path: string;
  /** Preferred lookup key when the bundle moves between /Applications and ~/Applications. */
  bundleId?: string;
}

export interface RaycastCommandTarget {
  /**
   * Canonical Raycast deeplink. Optional when the source fields are present,
   * because the deeplink can be rebuilt from them.
   */
  deeplink?: string;
  ownerOrAuthor?: string;
  extensionName?: string;
  commandName?: string;
  extensionTitle?: string;
  commandTitle?: string;
}

export interface ScriptCommandTarget {
  /** Absolute path to the script file. Used to check availability; the file is never executed by this extension. */
  path: string;
  /** Raycast command slug derived from @raycast.title. */
  commandSlug: string;
  /** Optional copied deeplink. Useful for custom directories or unusual titles. */
  deeplink?: string;
  packageName?: string;
}

export interface UrlTarget {
  url: string;
}

export interface FileTarget {
  /** Absolute path to a file or directory. */
  path: string;
  isDirectory?: boolean;
}

export interface FavoriteRef {
  /** Item kind the reference points at. */
  kind: ItemType;
  /**
   * Stable target key, independent of item ids:
   * `bundle:<bundleId>` / `path:<absolute path>` for applications and files,
   * `<owner>/<extension>/<command>` for Raycast commands,
   * `path:<absolute script path>` for script commands,
   * `url:<url>` for URLs.
   */
  key: string;
}

interface HubItemBase {
  id: string;
  title: string;
  sectionId: string;
  /** Empty string means "automatic icon"; otherwise icon:<key>, emoji:<value> or file:<absolute path>. */
  icon: string;
  description: string;
  keywords: string[];
  aliases: string[];
  order: number;
  createdAt: string;
  updatedAt: string;
}

export type HubItem =
  | (HubItemBase & { type: "application"; target: ApplicationTarget })
  | (HubItemBase & { type: "raycast-command"; target: RaycastCommandTarget })
  | (HubItemBase & { type: "script-command"; target: ScriptCommandTarget })
  | (HubItemBase & { type: "url"; target: UrlTarget })
  | (HubItemBase & { type: "file"; target: FileTarget });

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Item content supplied by the add/edit form. Identity and ordering are managed by operations. */
export type ItemDraft = DistributiveOmit<HubItem, "id" | "order" | "createdAt" | "updatedAt">;

export interface HubConfig {
  version: typeof CONFIG_VERSION;
  sections: HubSection[];
  items: HubItem[];
  /** Favorites are references to items (by stable target key), never duplicate item entries. */
  favorites: FavoriteRef[];
  createdAt: string;
  updatedAt: string;
}

export type ItemTarget = HubItem["target"];

export const TYPE_LABELS: Record<ItemType, string> = {
  application: "Application",
  "raycast-command": "Raycast Command",
  "script-command": "Script Command",
  url: "URL",
  file: "File",
};
