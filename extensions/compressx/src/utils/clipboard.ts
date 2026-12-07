import { environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { mkdirSync, readdirSync, rmSync, statSync } from "fs";
import path from "path";

export type ClipboardContent = { kind: "files"; paths: string[] } | { kind: "image"; path: string } | { kind: "empty" };

// Reads every copied file, or saves copied image data (such as a screenshot) to `argv[0]`.
// Raycast's Clipboard.read() only returns the first copied file, so this asks NSPasteboard directly.
const READ_CLIPBOARD_SCRIPT = `
ObjC.import("AppKit");
function run(argv) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  const options = $({ NSPasteboardURLReadingFileURLsOnlyKey: true });
  const urls = pasteboard.readObjectsForClassesOptions($([$.NSURL]), options);
  const files = [];
  if (urls && !urls.isNil()) {
    for (let i = 0; i < urls.count; i++) files.push(ObjC.unwrap(urls.objectAtIndex(i).path));
  }
  if (files.length > 0) return JSON.stringify({ kind: "files", paths: files });

  const types = [["public.png", "png"], ["public.tiff", "tiff"], ["public.jpeg", "jpg"]];
  for (const [type, extension] of types) {
    const data = pasteboard.dataForType(type);
    if (data && !data.isNil()) {
      const file = argv[0] + "/" + argv[1] + "." + extension;
      if (data.writeToFileAtomically(file, true)) return JSON.stringify({ kind: "image", path: file });
    }
  }
  return JSON.stringify({ kind: "empty" });
}
`;

const CLIPBOARD_FOLDER = () => path.join(environment.supportPath, "Clipboard");
const ONE_DAY = 24 * 60 * 60 * 1000;

/** Removes clipboard images saved more than a day ago, along with their compressed copies. */
const cleanUpOldImages = (folder: string) => {
  try {
    const now = Date.now();
    readdirSync(folder).forEach((name) => {
      const file = path.join(folder, name);
      if (now - statSync(file).mtimeMs > ONE_DAY) rmSync(file, { recursive: true, force: true });
    });
  } catch {
    // Nothing to clean up.
  }
};

const timestamp = () => new Date().toISOString().replace(/[:.]/g, "-");

export const readClipboard = async (): Promise<ClipboardContent> => {
  const folder = CLIPBOARD_FOLDER();
  mkdirSync(folder, { recursive: true });
  cleanUpOldImages(folder);
  // The script returns JSON, so the human-readable output is already machine-readable. Saving a large copied
  // image can take a moment, hence the longer timeout.
  const output = await runAppleScript(READ_CLIPBOARD_SCRIPT, [folder, `Clipboard ${timestamp()}`], {
    language: "JavaScript",
    timeout: 30_000,
  });
  return JSON.parse(output.trim()) as ClipboardContent;
};
