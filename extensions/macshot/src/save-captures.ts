import { constants, existsSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { assertCapturesExist, type Capture } from "./history-store";

/** Copies captures into a folder, never overwriting a file. Returns the ones it could not save, and why. */
export async function saveCaptures(captures: Capture[], folder: string) {
  const failed: Capture[] = [];
  let reason: string | undefined;
  // One at a time, so captures taken in the same second get predictable numbers.
  for (const capture of captures) {
    try {
      await saveCapture(capture, folder);
    } catch (error) {
      failed.push(capture);
      reason ??= explainFailure(error, folder);
    }
  }
  return { failed, reason };
}

/** Node's own messages are mostly two long internal paths. */
function explainFailure(error: unknown, folder: string): string {
  if (!existsSync(folder)) {
    return "The folder no longer exists";
  }
  switch ((error as NodeJS.ErrnoException).code) {
    case "EACCES":
    case "EPERM":
    case "EROFS":
      return "Raycast can't write to that folder";
    case "ENOSPC":
      return "The disk is full";
    default:
      return error instanceof Error ? error.message : String(error);
  }
}

async function saveCapture(capture: Capture, folder: string) {
  assertCapturesExist([capture]);
  const extension = extname(capture.imagePath);
  const name = `macshot ${formatTimestamp(capture.takenAt)}`;

  for (let attempt = 1; ; attempt++) {
    const suffix = attempt === 1 ? "" : ` (${attempt})`;
    try {
      // COPYFILE_EXCL fails when the file exists, even if it appeared a moment ago.
      await copyFile(capture.imagePath, join(folder, `${name}${suffix}${extension}`), constants.COPYFILE_EXCL);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || attempt === 1000) {
        throw error;
      }
    }
  }
}

function formatTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(".");
  return `${day} at ${time}`;
}
