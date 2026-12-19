import { Clipboard } from "@raycast/api";
import { fileURLToPath } from "node:url";
import { runAppleScript } from "../shell/run";
import type { ClipboardSnapshot } from "./detect";

const HAS_IMAGE_SCRIPT = `try
  the clipboard as «class PNGf»
  return "png"
end try
return ""`;

/** Writes the clipboard image as PNG into an already-created (empty) file at argv[1]. */
const WRITE_PNG_SCRIPT = `on run argv
  set outPath to item 1 of argv
  try
    set imageData to the clipboard as «class PNGf»
  on error
    return "none"
  end try
  set fileRef to open for access (POSIX file outPath) with write permission
  try
    set eof fileRef to 0
    write imageData to fileRef
    close access fileRef
  on error errMsg
    close access fileRef
    error errMsg
  end try
  return "ok"
end run`;

function normaliseFile(file: string | undefined): string | undefined {
  if (!file) {
    return undefined;
  }
  if (file.startsWith("file://")) {
    try {
      return fileURLToPath(file);
    } catch {
      return undefined;
    }
  }
  return file.startsWith("/") ? file : undefined;
}

export async function readClipboard(): Promise<ClipboardSnapshot> {
  const content = await Clipboard.read();
  const file = normaliseFile(content.file);
  let hasImage = false;
  if (!file && !content.text?.trim()) {
    hasImage = (await runAppleScript(HAS_IMAGE_SCRIPT).catch(() => "")) !== "";
  }
  return { text: content.text, html: content.html, file, hasImage };
}

/** Fills `path` (which must already exist and be empty) with the clipboard image. Returns false if there was none. */
export async function writeClipboardImage(path: string): Promise<boolean> {
  return (await runAppleScript(WRITE_PNG_SCRIPT, [path], { timeoutMs: 20_000 })) === "ok";
}
