import fs from "node:fs";
import path from "node:path";
import { safeFolderName } from "./download-name.js";
import { finishedBase, removeFinishingTemps } from "./live-finish.js";
import { LIVE_CAPTURE_NAME, liveTimestamp } from "./live.js";

export function createPartsFolder(parent: string, title?: string): string {
  const stamp = liveTimestamp(new Date());
  const folder = fs.mkdtempSync(path.join(parent, `${safeFolderName(title ?? "", "Live")} ${stamp}-`));
  fs.mkdirSync(path.join(folder, ".capture"), { mode: 0o700 });
  return folder;
}

export function partFiles(folder: string, pending: boolean): string[] {
  const directory = pending ? path.join(folder, ".capture") : folder;
  const pattern = pending ? /^Part-\d{5,}\.mkv$/ : /^Part-\d{5,}(?: \(\d+\))?\.(mp4|mkv|webm)$/;
  try {
    if (!fs.lstatSync(folder).isDirectory() || !fs.lstatSync(directory).isDirectory()) return [];
    return fs
      .readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && pattern.test(entry.name))
      .map((entry) => path.join(directory, entry.name))
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function partBase(file: string): string {
  return path.join(path.dirname(path.dirname(file)), path.basename(finishedBase(file)));
}

function captureFiles(folder: string): string[] {
  const work = path.join(folder, ".capture");
  if (
    !fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory() ||
    !fs.lstatSync(work, { throwIfNoEntry: false })?.isDirectory()
  )
    return [];
  return [LIVE_CAPTURE_NAME, "capture.txt", "capture.txt.mp4", "capture.txt.webm", "capture.txt.mkv"]
    .flatMap((name) => [name, `${name}.part`])
    .map((name) => path.join(work, name))
    .filter((file) => fs.lstatSync(file, { throwIfNoEntry: false })?.isFile());
}

function isCaptureMetadata(file: string): boolean {
  if (!fs.statSync(file).size) return true;
  const header = Buffer.alloc(12);
  const descriptor = fs.openSync(file, "r");
  try {
    fs.readSync(descriptor, header);
    return header.toString() === ";FFMETADATA1";
  } finally {
    fs.closeSync(descriptor);
  }
}

export function unfinishedParts(folder: string): string[] {
  const pending = partFiles(folder, true).filter((file) => fs.lstatSync(file, { throwIfNoEntry: false })?.size);
  return [...pending, ...captureFiles(folder).filter((file) => !isCaptureMetadata(file))];
}

export function cleanParts(folder: string, discard: boolean): void {
  const work = path.join(folder, ".capture");
  try {
    if (!fs.lstatSync(folder).isDirectory() || !fs.lstatSync(work).isDirectory()) return;
    for (const file of [...partFiles(folder, true), ...captureFiles(folder)]) {
      try {
        const segment = path.basename(file).startsWith("Part-");
        if (segment) removeFinishingTemps(partBase(file));
        if (discard || (segment ? !fs.statSync(file).size : isCaptureMetadata(file))) fs.unlinkSync(file);
      } catch {
        continue;
      }
    }
    fs.rmdirSync(work);
    fs.rmdirSync(folder);
  } catch {
    return;
  }
}
