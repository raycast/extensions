import { runAppleScript } from "@raycast/utils";

/**
 * What the clipboard holds for an import, read in JavaScript for Automation: the files copied in
 * Finder, else an image written to `argv[0]` plus its format's extension. HEIC, JPEG and PNG keep
 * their own bytes (and a photo its metadata); TIFF, what many apps copy, is turned into PNG.
 */
export const CLIPBOARD_SCRIPT = `ObjC.import("AppKit");
function run(argv) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  const urls = pasteboard.readObjectsForClassesOptions($([$.NSURL]), $({ NSPasteboardURLReadingFileURLsOnlyKey: true }));
  const files = [];
  if (!urls.isNil()) for (let i = 0; i < urls.count; i++) files.push(urls.objectAtIndex(i).path.js);
  if (files.length > 0) return JSON.stringify({ files });
  const save = (data, ext) => {
    const path = argv[0] + ext;
    return JSON.stringify({ files, image: data.writeToFileAtomically(path, true) ? path : undefined });
  };
  for (const [type, ext] of [["public.heic", ".heic"], ["public.jpeg", ".jpg"], ["public.png", ".png"]]) {
    const data = pasteboard.dataForType(type);
    if (!data.isNil()) return save(data, ext);
  }
  const tiff = pasteboard.dataForType($.NSPasteboardTypeTIFF);
  const image = tiff.isNil() ? tiff : $.NSBitmapImageRep.imageRepWithData(tiff);
  if (image.isNil()) return JSON.stringify({ files });
  return save(image.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()), ".png");
}`;

export type ClipboardContent = { files: string[]; image?: string };

/** The files copied in Finder, or the clipboard's image saved at `imagePath` with its format's extension. */
export async function readClipboardForImport(imagePath: string): Promise<ClipboardContent> {
  const output = await runAppleScript(CLIPBOARD_SCRIPT, [imagePath], { language: "JavaScript", timeout: 15000 });
  const content = JSON.parse(output) as Partial<ClipboardContent>;
  return { files: Array.isArray(content.files) ? content.files : [], image: content.image || undefined };
}

/**
 * Makes `argv[0]` the desktop picture of every screen, as System Settings does for the Space each
 * screen shows (`NSWorkspace`'s `setDesktopImageURL`); returns how many screens. Needs no permission.
 */
export const DESKTOP_SCRIPT = `ObjC.import("AppKit");
function run(argv) {
  const url = $.NSURL.fileURLWithPath(argv[0]);
  const screens = $.NSScreen.screens;
  for (let i = 0; i < screens.count; i++) {
    const error = Ref();
    if (!$.NSWorkspace.sharedWorkspace.setDesktopImageURLForScreenOptionsError(url, screens.objectAtIndex(i), $({}), error)) {
      throw new Error(error[0].isNil() ? "macOS refused the picture" : error[0].localizedDescription.js);
    }
  }
  return screens.count;
}`;

/** Sets the desktop picture of every screen; resolves to how many screens. */
export async function setDesktopPicture(file: string): Promise<number> {
  return Number(await runAppleScript(DESKTOP_SCRIPT, [file], { language: "JavaScript", timeout: 15000 }));
}
