import { existsSync, watch } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// macshot is sandboxed, so its history lives inside its container.
const historyDirectory = join(
  homedir(),
  "Library/Containers/com.sw33tlie.macshot.macshot/Data/Library/Application Support/com.sw33tlie.macshot/history",
);

export const fullDiskAccessUrl = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";

// Swift encodes dates as seconds since 2001-01-01 UTC.
const swiftReferenceDate = Date.UTC(2001, 0, 1);

const uuidPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const extensionPattern = /^[a-z]+$/i;

export interface Capture {
  id: string;
  imagePath: string;
  thumbnailPath: string;
  /** When the capture was last edited, or taken if it was never edited. */
  date: Date;
  takenAt: Date;
  width: number;
  height: number;
  hasAnnotations: boolean;
}

/** Reads macshot's history index, newest first. Never writes to it: macshot owns the folder. */
export async function loadCaptures(directory = historyDirectory): Promise<Capture[]> {
  let contents: string;
  try {
    contents = await readFile(join(directory, "index.json"), "utf8");
  } catch (error) {
    if (hasCode(error, "ENOENT")) {
      return [];
    }
    throw error;
  }

  const records: unknown = JSON.parse(contents);
  if (!Array.isArray(records)) {
    throw new Error("macshot's history has an unexpected format.");
  }

  return records
    .map((record) => parseCapture(record, directory))
    .filter((capture) => capture !== undefined)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** Calls back when macshot adds, edits or removes a capture. Returns a function that stops watching. */
export function watchHistory(onChange: () => void): () => void {
  try {
    const watcher = watch(historyDirectory, (_, name) => {
      if (name === "index.json") {
        onChange();
      }
    });
    watcher.on("error", () => watcher.close());
    return () => watcher.close();
  } catch {
    // There is no history yet, or Raycast can't read it. The list explains both.
    return () => {};
  }
}

/** Throws if macshot has deleted any of the files, as it does when a capture is edited or its history is full. */
export function assertCapturesExist(captures: Capture[]) {
  const missing = captures.filter((capture) => !existsSync(capture.imagePath)).length;
  if (missing > 0) {
    throw new Error(`macshot has changed or removed ${captures.length === 1 ? "it" : `${missing} of them`}`);
  }
}

export function isPermissionError(error: unknown): boolean {
  return hasCode(error, "EPERM") || hasCode(error, "EACCES");
}

function parseCapture(record: unknown, directory: string): Capture | undefined {
  if (typeof record !== "object" || record === null) {
    return undefined;
  }

  const {
    id,
    fileExtension = "png",
    timestamp,
    lastEditedAt,
    pixelWidth,
    pixelHeight,
    hasAnnotations,
    revision,
  } = record as Record<string, unknown>;

  // These become path components, so anything malformed is dropped, as macshot does.
  if (!isMatch(id, uuidPattern) || !isMatch(fileExtension, extensionPattern)) {
    return undefined;
  }
  if (revision != null && !isMatch(revision, uuidPattern)) {
    return undefined;
  }

  // Newer saves use <id>/<revision>/image.png, older ones <id>.png.
  const folder = revision ? join(directory, id, revision as string) : directory;
  const imagePath = join(folder, revision ? `image.${fileExtension}` : `${id}.${fileExtension}`);
  if (!existsSync(imagePath)) {
    return undefined;
  }
  const previews = ["preview.png", "thumb.png"].map((name) => join(folder, revision ? name : `${id}_${name}`));

  return {
    id,
    imagePath,
    thumbnailPath: previews.find((path) => existsSync(path)) ?? imagePath,
    date: parseSwiftDate(typeof lastEditedAt === "number" ? lastEditedAt : timestamp),
    takenAt: parseSwiftDate(timestamp),
    width: Number(pixelWidth) || 0,
    height: Number(pixelHeight) || 0,
    hasAnnotations: hasAnnotations === true,
  };
}

/** Like macshot, uses 1970 for a missing or impossible date. */
function parseSwiftDate(seconds: unknown): Date {
  const date = new Date(typeof seconds === "number" ? swiftReferenceDate + seconds * 1000 : 0);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function isMatch(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}
