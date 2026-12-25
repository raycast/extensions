import { getApplications, getSelectedFinderItems, open, showToast, Toast } from "@raycast/api";

export const FORMA_BUNDLE_ID = "app.forma.mac";
export const DOWNLOAD_URL = "https://formakit.app/download";

export type Preset = "balanced" | "small" | "high" | "last";

export const PRESETS: { value: Preset; title: string; subtitle: string }[] = [
  { value: "balanced", title: "Balanced", subtitle: "Good quality, much smaller files" },
  { value: "small", title: "Small", subtitle: "Smallest files, some quality loss" },
  { value: "high", title: "High Quality", subtitle: "Near-original quality, modest savings" },
  { value: "last", title: "My Forma Settings", subtitle: "Whatever is set in Forma right now (Forma 1.1 or later)" },
];

export type FormatGroup = { title: string; formats: { value: string; title: string }[] };

export const FORMAT_GROUPS: FormatGroup[] = [
  {
    title: "Video",
    formats: [{ value: "mp4", title: "MP4" }],
  },
  {
    title: "Images",
    formats: [
      { value: "jpg", title: "JPG" },
      { value: "png", title: "PNG" },
      { value: "heic", title: "HEIC" },
      { value: "tiff", title: "TIFF" },
      { value: "avif", title: "AVIF" },
      { value: "gif", title: "GIF" },
    ],
  },
  {
    title: "Audio",
    formats: [
      { value: "m4a", title: "M4A" },
      { value: "wav", title: "WAV" },
      { value: "aiff", title: "AIFF" },
      { value: "flac", title: "FLAC" },
    ],
  },
  {
    title: "Archives",
    formats: [{ value: "zip", title: "ZIP" }],
  },
];

/**
 * Builds a forma:// deep link. URLSearchParams handles percent-encoding and repeated keys carry multiple paths.
 * URLSearchParams writes spaces as "+", which Foundation's URLComponents does not decode, so swap them for "%20".
 * A literal "+" in a path is already encoded as "%2B", so this replacement is lossless.
 */
export function buildFormaUrl(action: string, paths: string[] = [], extra: Record<string, string> = {}): string {
  const params = new URLSearchParams();
  for (const path of paths) params.append("path", path);
  for (const [key, value] of Object.entries(extra)) params.append(key, value);
  const query = params.toString().replace(/\+/g, "%20");
  return query ? `forma://${action}?${query}` : `forma://${action}`;
}

/** Returns the absolute paths selected in Finder, or an empty list if nothing is selected or Finder is unavailable. */
export async function getFinderPaths(): Promise<string[]> {
  try {
    const items = await getSelectedFinderItems();
    return items.map((item) => item.path);
  } catch {
    return [];
  }
}

export async function isFormaInstalled(): Promise<boolean> {
  try {
    const apps = await getApplications();
    return apps.some((app) => app.bundleId === FORMA_BUNDLE_ID);
  } catch {
    // If the app list cannot be read, let the open call decide.
    return true;
  }
}

export async function showNotInstalledToast(): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: "Forma is not installed",
    message: "Get Forma for Mac to compress and convert files locally.",
    primaryAction: {
      title: "Download Forma",
      onAction: () => open(DOWNLOAD_URL),
    },
  });
}

export async function showNoSelectionToast(): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title: "Select files in Finder first" });
}

/** Opens a deep link in Forma. Returns true on success; shows a friendly toast otherwise. */
export async function openInForma(url: string): Promise<boolean> {
  if (!(await isFormaInstalled())) {
    await showNotInstalledToast();
    return false;
  }
  try {
    await open(url, FORMA_BUNDLE_ID);
    return true;
  } catch {
    await showNotInstalledToast();
    return false;
  }
}

/** Shared flow for commands that act on the Finder selection. */
export async function runWithSelection(action: string, extra: Record<string, string> = {}): Promise<boolean> {
  const paths = await getFinderPaths();
  if (paths.length === 0) {
    await showNoSelectionToast();
    return false;
  }
  return openInForma(buildFormaUrl(action, paths, extra));
}

export function fileCountLabel(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}
