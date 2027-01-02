import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { isVideo, type Selection, sortSelection } from "./videos.ts";

const finderBundleId = "com.apple.finder";

export const automationSettingsURL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

export class FinderAccessError extends Error {
  readonly title = "Raycast can't read Finder";

  constructor(
    message = "Allow Raycast to control Finder in System Settings > Privacy & Security > Automation, then try again.",
  ) {
    super(message);
    this.name = "FinderAccessError";
  }
}

export interface SelectionSources {
  getFinderItems(): Promise<{ path: string }[]>;
  getFrontmostBundleId(): Promise<string | undefined>;
  readClipboardFile(): Promise<string | undefined>;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return String(error);
}

export function isFinderPermissionError(error: unknown): boolean {
  return /-1743\b|not (authori[sz]ed|allowed) to send apple events|not permitted|permission denied|automation/i.test(
    errorMessage(error),
  );
}

export function isFinderNotFrontmostError(error: unknown): boolean {
  return /finder (isn't|is not) the frontmost application/i.test(errorMessage(error));
}

/** The files selected in Finder. If Finder isn't frontmost or has no selection, a video copied to the clipboard. */
export async function resolveSelection(sources: SelectionSources): Promise<Selection> {
  const selected = await readFinderPaths(sources);
  if (selected.length > 0) return sortSelection(selected);

  const file = await sources.readClipboardFile();
  const copied = file?.startsWith("file://") ? fileURLToPath(file) : file;
  return copied && isVideo(copied) ? sortSelection([copied], true) : sortSelection([]);
}

/** Whether the current Finder or clipboard selection differs from `selection`. */
export async function hasSelectionChanged(selection: Selection, sources: SelectionSources): Promise<boolean> {
  const current = await resolveSelection(sources);
  return !isDeepStrictEqual(current.videos, selection.videos) || current.fromClipboard !== selection.fromClipboard;
}

async function readFinderPaths(sources: SelectionSources): Promise<string[]> {
  try {
    return (await sources.getFinderItems()).map((item) => item.path);
  } catch (error) {
    if (isFinderPermissionError(error)) throw new FinderAccessError();
    if (isFinderNotFrontmostError(error)) return [];

    // Only fall back to the clipboard when another app is actually in front.
    const bundleId = await sources.getFrontmostBundleId().catch(() => undefined);
    if (bundleId && bundleId !== finderBundleId) return [];

    throw error;
  }
}
