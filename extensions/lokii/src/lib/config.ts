import { LokiiWindowMode } from "./lokii-handoff";
import {
  FILE_TYPE_OPTIONS,
  FileTypeFilter,
  QuerySort,
  SORT_OPTIONS,
} from "./protocol";

export interface RawExtensionPreferences {
  defaultSort?: string;
  defaultWindow?: string;
  includeOffline?: boolean;
  showDetailByDefault?: boolean;
  socketPath?: string;
}

export interface ExtensionConfig {
  readonly defaultSort: QuerySort;
  readonly defaultWindow: LokiiWindowMode;
  readonly includeOffline: boolean;
  readonly showDetailByDefault: boolean;
  readonly socketPath?: string;
}

export function parseQuerySort(
  value: string | undefined,
): QuerySort | undefined {
  if (!value) {
    return undefined;
  }
  return SORT_OPTIONS.find((option) => option.value === value)?.value;
}

export function parseFileTypeFilter(
  value: string | undefined,
): FileTypeFilter | undefined {
  if (!value) {
    return undefined;
  }
  return FILE_TYPE_OPTIONS.find((option) => option.value === value)?.value;
}

export function parseWindowMode(value: string | undefined): LokiiWindowMode {
  return value === "floating" ? "floating" : "standard";
}

export function parseExtensionConfig(
  raw: RawExtensionPreferences,
): ExtensionConfig {
  const customSocketPath = raw.socketPath?.trim();
  return {
    defaultSort: parseQuerySort(raw.defaultSort) ?? "relevance",
    defaultWindow: parseWindowMode(raw.defaultWindow),
    includeOffline: raw.includeOffline ?? true,
    showDetailByDefault: raw.showDetailByDefault ?? false,
    socketPath:
      customSocketPath && customSocketPath.length > 0
        ? customSocketPath
        : undefined,
  };
}
