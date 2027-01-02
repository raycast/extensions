import fs from "node:fs";
import path from "node:path";
import { uniqueFilePath } from "./unique-path.js";

/**
 * Write `transcript` into `folder` as `<title>.txt` (numbered when that name is
 * taken) and return the path written. Defense in depth: sanitizeVideoTitle
 * already strips separators, but a title that would put the file anywhere but
 * `folder` itself (`..`, a subfolder) is refused before anything is written.
 */
export function saveTranscript(folder: string, title: string, transcript: string): string {
  const filePath = uniqueFilePath(folder, title, "txt");
  if (path.dirname(path.resolve(filePath)) !== path.resolve(folder)) {
    throw new Error("Refusing to write the transcript outside the chosen folder.");
  }
  fs.writeFileSync(filePath, transcript, "utf-8");
  return filePath;
}
