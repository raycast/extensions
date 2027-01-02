import { Color } from "@raycast/api";

export type UnitSystem = "auto" | "decimal" | "binary";

export type StorageCategoryId =
  "documents" | "applications" | "developer" | "photos" | "music" | "movies" | "trash" | "systemData" | "os";

export interface StorageCategory {
  id: StorageCategoryId;
  label: string;
  bytes: number;
  hexColor: string;
  raycastColor: Color;
  paths: string[];
  isPartial?: boolean;
}

export interface VolumeSummary {
  id: string;
  name: string;
  mountPoint: string;
  filesystem: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  rawFreeBytes: number;
  purgeableBytes: number;
}

export interface StorageSnapshot {
  platform: "darwin" | "win32" | "other";
  volume: VolumeSummary;
  categories: StorageCategory[];
  scannedAt: number;
  categoriesComplete: boolean;
  hasPartialCategories?: boolean;
}

export interface CategoryMeta {
  label: string;
  hexColor: string;
  raycastColor: Color;
}

export const CATEGORY_META: Record<StorageCategoryId, CategoryMeta> = {
  documents: {
    label: "Documents",
    hexColor: "#FF3B30",
    raycastColor: Color.Red,
  },
  applications: {
    label: "Applications",
    hexColor: "#FF9500",
    raycastColor: Color.Orange,
  },
  developer: {
    label: "Developer",
    hexColor: "#FFCC00",
    raycastColor: Color.Yellow,
  },
  photos: {
    label: "Photos",
    hexColor: "#34C759",
    raycastColor: Color.Green,
  },
  music: {
    label: "Music",
    hexColor: "#32ADE6",
    raycastColor: Color.Blue,
  },
  movies: {
    label: "Movies",
    hexColor: "#AF52DE",
    raycastColor: Color.Purple,
  },
  trash: {
    label: "Trash",
    hexColor: "#5AC8FA",
    raycastColor: Color.Blue,
  },
  systemData: {
    label: "System Data",
    hexColor: "#8E8E93",
    raycastColor: Color.SecondaryText,
  },
  os: {
    label: "macOS",
    hexColor: "#AEAEB2",
    raycastColor: Color.SecondaryText,
  },
};

export const CATEGORY_ORDER: StorageCategoryId[] = [
  "documents",
  "applications",
  "developer",
  "photos",
  "music",
  "movies",
  "trash",
  "systemData",
  "os",
];
