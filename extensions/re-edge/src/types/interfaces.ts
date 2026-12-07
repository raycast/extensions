import { ReactNode } from "react";
import { Icon, Image } from "@raycast/api";
import { getFavicon } from "@raycast/utils";

export interface Preferences {
  readonly buildChoice: SettingsBuildChoice;
  readonly openTabInProfile: SettingsProfileOpenBehaviour;
}

export enum SettingsBuildChoice {
  Stable = "stable",
  Dev = "dev",
  Beta = "beta",
  Canary = "canary",
}

export enum SettingsProfileOpenBehaviour {
  Default = "default",
  ProfileCurrent = "profile_current",
  ProfileOriginal = "profile_original",
}

export interface SearchResult<T> {
  readonly isLoading: boolean;
  readonly errorView?: ReactNode;
  readonly data?: T[];
  readonly revalidate?: (profileId: string) => void;
}

export interface HistoryEntry {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly lastVisited: Date | string | number;
}

export interface ClosedTabEntry {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly closedAt?: Date;
  readonly profile: string;
}

export interface DownloadEntry {
  readonly id: string;
  readonly targetPath: string;
  readonly tabUrl: string;
  readonly sourceUrl: string;
  readonly totalBytes: number;
  readonly state: number;
  readonly mimeType: string;
  readonly startTime: string;
}

export type GroupedEntries = Map<string, HistoryEntry[]>;

export type TabAudioState = "playing" | "muted" | "none";

export class Tab {
  static readonly TAB_CONTENTS_SEPARATOR: string = "~~~";

  constructor(
    public readonly title: string,
    public readonly url: string,
    public readonly favicon: string,
    public readonly windowsIndex: number,
    public readonly tabIndex: number,
    public readonly hwnd: number,
    public readonly rawTitle: string = title,
    public readonly minimized: boolean = false,
    public readonly selected: boolean = false,
    public readonly audio: TabAudioState = "none",
    public readonly pinned: boolean = false,
  ) {}

  key(): string {
    return `${this.hwnd}${Tab.TAB_CONTENTS_SEPARATOR}${this.tabIndex}`;
  }

  urlWithoutScheme(): string {
    if (!this.url) return "";
    return this.url.replace(/(^\w+:|^)\/\//, "").replace(/^www\./, "");
  }

  markdownLink(): string {
    const safeTitle = this.title.replace(/\[/g, "\\[").replace(/\]/g, "\\]");
    return this.url ? `[${safeTitle}](${this.url})` : this.title;
  }

  googleFavicon(): Image.ImageLike {
    if (this.url && /^https?:\/\//i.test(this.url)) {
      return getFavicon(this.url);
    }
    return Icon.Globe;
  }
}

type BookmarkNodeType = "folder" | "url";

export interface BookmarkDirectory {
  date_added: string;
  children?: BookmarkDirectory[];
  type: BookmarkNodeType;
  id: string;
  guid: string;
  source?: string;
  url?: string;
  name: string;
  [key: string]: unknown;
}

export interface RawBookmarkRoot {
  [key: string]: BookmarkDirectory;
}

export interface RawBookmarks {
  roots: RawBookmarkRoot;
  [key: string]: unknown;
}

export interface WorkspaceCache {
  edgeWorkspaceCacheVersion: number;
  workspaces: Workspace[];
}

export interface Workspace {
  accent: boolean;
  active: boolean;
  collaboratorsCount: number;
  color: WorkspaceColor;
  connectionUrl: string;
  count: number;
  edgeWorkspaceVersion: number;
  id: string;
  isOwner: boolean;
  isolated: boolean;
  last_active_time: number;
  menuSubtitle: string;
  name: string;
  shared: boolean;
  showDisconnectedUI: boolean;
  workspaceFluidStatus: number;
}

export enum WorkspaceColor {
  Blue = 0,
  Cyan = 1,
  Tea = 2,
  Red = 3,
  Gray = 4,
  Yellow = 5,
  Zinc = 6,
  Orange = 7,
  Amber = 8,
  Pink = 9,
  Purple = 10,
  Green = 11,
  Transparent = 12,
  Slate = 13,
}

export const workspaceHexMap: Record<WorkspaceColor, string> = {
  [WorkspaceColor.Blue]: "#69A0FA",
  [WorkspaceColor.Cyan]: "#58D3DC",
  [WorkspaceColor.Tea]: "#A3E635",
  [WorkspaceColor.Red]: "#EE5FB7",
  [WorkspaceColor.Gray]: "#9D9B99",
  [WorkspaceColor.Yellow]: "#FEB967",
  [WorkspaceColor.Zinc]: "#DFDFDF",
  [WorkspaceColor.Orange]: "#E9835E",
  [WorkspaceColor.Amber]: "#DE8E63",
  [WorkspaceColor.Pink]: "#CF87DA",
  [WorkspaceColor.Purple]: "#AB84FF",
  [WorkspaceColor.Green]: "#5AE0A0",
  [WorkspaceColor.Transparent]: "#00000000",
  [WorkspaceColor.Slate]: "#C7DCED",
};

export interface EdgeProfile {
  readonly name: string;
  readonly id: string;
}
