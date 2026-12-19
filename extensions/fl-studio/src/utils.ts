import { closeMainWindow, getPreferenceValues, open } from "@raycast/api";
import { homedir } from "node:os";
import {
  resolvePrimaryProjectsFolder,
  type PrimaryProjectsSource,
  type ResolvedPrimaryProjectsFolder,
} from "./lib/fl-studio-paths.js";
import { normalizePathForCompare } from "./lib/paths.js";
import type { Location } from "./models/location.js";

export const PRIMARY_LOCATION_ID = "fl-studio-projects";

export type PrimaryLocationResolution = {
  location?: Location;
  source?: PrimaryProjectsSource;
  missingMessage?: string;
  resolved: ResolvedPrimaryProjectsFolder;
};

export function locationIcon(locationId: string): string | undefined {
  return locationId === PRIMARY_LOCATION_ID ? "fl-studio.png" : undefined;
}

export function displayPath(path: string, home = homedir(), platform = process.platform): string {
  if (platform === "win32" || !home) return path;
  const trimmedHome = home.endsWith("/") ? home.slice(0, -1) : home;
  if (path === trimmedHome) return "~";
  if (path.startsWith(`${trimmedHome}/`)) return `~${path.slice(trimmedHome.length)}`;
  return path;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export async function openProject(filePath: string): Promise<void> {
  await open(filePath);
  await closeMainWindow();
}

export function shouldScanRenders(): boolean {
  const { scanRenders } = getPreferenceValues<Preferences>();
  return scanRenders ?? true;
}

export async function resolvePrimaryLocation(): Promise<PrimaryLocationResolution> {
  const { projectsFolder } = getPreferenceValues<Preferences>();
  const resolved = await resolvePrimaryProjectsFolder({ preferencePath: projectsFolder });
  if (resolved.status === "missing") {
    return { missingMessage: resolved.message, resolved };
  }

  return {
    location: {
      id: PRIMARY_LOCATION_ID,
      name: "FL Studio Projects",
      path: resolved.path,
    },
    source: resolved.source,
    resolved,
  };
}

export function getProjectLocations(primary: Location | undefined, saved: Location[]): Location[] {
  const seen = new Set<string>();
  const all = primary ? [primary, ...saved] : saved;
  return all.filter((location) => {
    const path = normalizePathForCompare(location.path);
    if (seen.has(path)) return false;
    seen.add(path);
    return true;
  });
}
