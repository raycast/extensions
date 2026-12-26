import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// Raycast's Clipboard API can't read image data or write more than one file, so these go through
// AppKit. Paths are passed as arguments, never interpolated, so any file name is safe.
const readScript = `
ObjC.import("AppKit");
function run([imagePath]) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  const options = $.NSDictionary.dictionaryWithObjectForKey(true, $.NSPasteboardURLReadingFileURLsOnlyKey);
  const urls = pasteboard.readObjectsForClassesOptions($([$.NSURL]), options);
  // Files come first: Finder also puts the file's icon on the clipboard as an image.
  if (!urls.isNil() && urls.count > 0) {
    return JSON.stringify({ files: ObjC.unwrap(urls).map((url) => ObjC.unwrap(url.path)) });
  }
  const image = $.NSImage.alloc.initWithPasteboard(pasteboard);
  if (image.isNil() || !image.isValid) return JSON.stringify({ files: [] });
  const tiff = image.TIFFRepresentation;
  if (tiff.isNil()) return JSON.stringify({ files: [] });
  const bitmap = $.NSBitmapImageRep.imageRepWithData(tiff);
  const png = bitmap.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $.NSDictionary.dictionary);
  if (!png.writeToFileAtomically(imagePath, true)) throw new Error("Could not save the clipboard image");
  return JSON.stringify({ files: [imagePath] });
}`;

const writeScript = `
ObjC.import("AppKit");
function run([seconds, ...paths]) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  pasteboard.clearContents;
  if (!pasteboard.writeObjects($(paths.map((path) => $.NSURL.fileURLWithPath(path))))) {
    throw new Error("Could not write to the clipboard");
  }
  // Items are handed over in the background, and any still pending are lost when this exits.
  $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(Number(seconds)));
}`;

const countScript = `
ObjC.import("AppKit");
function run() {
  return $.NSPasteboard.generalPasteboard.pasteboardItems.count;
}`;

/** Returns the files on the clipboard. If it holds a copied image instead, saves it to `imagePath` and returns that. */
export async function readClipboardFiles(imagePath: string): Promise<string[]> {
  return JSON.parse(await runScript(readScript, [imagePath])).files;
}

export async function copyFilesToClipboard(paths: string[]) {
  for (const seconds of [0.3, 1.5]) {
    await runScript(writeScript, [String(seconds), ...paths]);
    if (Number(await runScript(countScript, [])) === paths.length) {
      return;
    }
  }
  throw new Error("Not every capture reached the clipboard. Try again.");
}

async function runScript(script: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, ...args]);
  return stdout;
}
