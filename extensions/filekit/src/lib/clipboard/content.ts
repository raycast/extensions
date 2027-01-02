import { randomUUID } from "node:crypto";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileKitError } from "../errors";
import { type ClipboardSnapshot, detectClipboard, weblocContent } from "./detect";
import { readClipboard, writeClipboardImage } from "./read";

/** What a workflow's Create File step saves from the clipboard. */
export type ClipboardFile =
  | { kind: "content"; content: string | Uint8Array; extension: string }
  | { kind: "copy"; source: string; isDirectory: boolean; extension: string };

async function clipboardImage(): Promise<Uint8Array> {
  const temp = join(tmpdir(), `filekit-clipboard-${randomUUID()}.png`);
  try {
    await writeFile(temp, "", { flag: "wx", mode: 0o600 });
    if (!(await writeClipboardImage(temp)))
      throw new FileKitError("clipboard-empty", "The clipboard image couldn't be read");
    return await readFile(temp);
  } finally {
    await rm(temp, { force: true });
  }
}

/** Turns the clipboard into a file to save, detecting its type the way New File from Clipboard does. */
export async function clipboardFile(
  snapshot: ClipboardSnapshot,
  readImage: () => Promise<Uint8Array> = clipboardImage,
): Promise<ClipboardFile> {
  const found = detectClipboard(snapshot);
  switch (found.kind) {
    case "empty":
      throw new FileKitError("clipboard-empty", "The clipboard is empty", "Copy some text, an image, or a file first.");
    case "file": {
      const info = await stat(found.path).catch(() => undefined);
      if (!info) throw new FileKitError("clipboard-empty", "The copied file no longer exists");
      const isDirectory = info.isDirectory();
      return { kind: "copy", source: found.path, isDirectory, extension: isDirectory ? "" : found.extension };
    }
    case "image":
      return { kind: "content", content: await readImage(), extension: found.extension };
    case "url":
      return { kind: "content", content: weblocContent(found.url), extension: found.extension };
    default:
      return { kind: "content", content: found.content, extension: found.extension };
  }
}

export async function readClipboardFile(): Promise<ClipboardFile> {
  return clipboardFile(await readClipboard());
}
