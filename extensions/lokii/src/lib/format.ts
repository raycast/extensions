import os from "node:os";
import path from "node:path";
import {
  FILE_TYPE_OPTIONS,
  FileTypeFilter,
  QuerySort,
  SORT_OPTIONS,
  SearchResultItem,
} from "./protocol";

const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  let value = bytes;
  let unitIndex = 0;
  while (value >= 1000 && unitIndex < SIZE_UNITS.length - 1) {
    value /= 1000;
    unitIndex += 1;
  }

  if (unitIndex === 0) {
    return `${Math.round(value)} B`;
  }

  const formatted =
    value >= 100
      ? Math.round(value).toString()
      : Number(value.toFixed(1)).toString();
  return `${formatted} ${SIZE_UNITS[unitIndex]}`;
}

export function formatTimestamp(unixSeconds: number): string {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return "Unavailable";
  }
  return DATE_TIME_FORMATTER.format(new Date(unixSeconds * 1000));
}

export function abbreviatePath(
  fullPath: string,
  homeDir: string = os.homedir(),
): string {
  const normalizedHome =
    homeDir.length > 1 ? homeDir.replace(/\/+$/, "") : homeDir;
  if (!normalizedHome) {
    return fullPath;
  }
  if (fullPath === normalizedHome) {
    return "~";
  }
  if (fullPath.startsWith(`${normalizedHome}/`)) {
    return `~${fullPath.slice(normalizedHome.length)}`;
  }
  return fullPath;
}

export function parentDir(fullPath: string): string {
  if (fullPath === "/") {
    return "/";
  }
  return path.posix.dirname(fullPath);
}

export function formatResultTitle(
  item: Pick<SearchResultItem, "name" | "displayName">,
): string {
  const display = item.displayName?.trim();
  if (display && display !== item.name) {
    return `${display} (${item.name})`;
  }
  return item.name;
}

export function formatFileKind(
  item: Pick<SearchResultItem, "name" | "isDir" | "extension">,
): string {
  if (item.isDir) {
    if (
      item.extension.toLowerCase() === "app" ||
      item.name.toLowerCase().endsWith(".app")
    ) {
      return "Application";
    }
    return "Folder";
  }
  const ext = item.extension.trim();
  if (ext.length > 0) {
    return `${ext.toUpperCase()} File`;
  }
  return "File";
}

export function formatSortLabel(sort: QuerySort): string {
  return (
    SORT_OPTIONS.find((option) => option.value === sort)?.title ?? "Relevance"
  );
}

export function formatFileTypeLabel(fileType: FileTypeFilter): string {
  return (
    FILE_TYPE_OPTIONS.find((option) => option.value === fileType)?.title ??
    "All Files"
  );
}
