import { Clipboard } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { unlink } from "node:fs/promises";
import { AfterPaste, PasteMode } from "./preferences";

const COPY_PNG_SCRIPT = `
on run argv
  set the clipboard to (read (POSIX file (item 1 of argv)) as «class PNGf»)
end run
`.trim();

const CMD_V_JXA = `ObjC.import('Cocoa');
const down = $.CGEventCreateKeyboardEvent($.nil, 9, true);
$.CGEventSetFlags(down, $.kCGEventFlagMaskCommand);
const up = $.CGEventCreateKeyboardEvent($.nil, 9, false);
$.CGEventSetFlags(up, $.kCGEventFlagMaskCommand);
$.CGEventPost($.kCGHIDEventTap, down);
$.CGEventPost($.kCGHIDEventTap, up);`;

async function copyPngImage(file: string): Promise<void> {
  try {
    await runAppleScript(COPY_PNG_SCRIPT, [file]);
  } catch (error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    const firstLine = typeof stderr === "string" ? stderr.trim().split(/\r?\n/, 1)[0] : undefined;
    throw new Error(["Could not put the image on the clipboard.", firstLine].filter(Boolean).join(" "));
  }
}

async function pastePngImage(file: string): Promise<void> {
  await copyPngImage(file);
  try {
    await runAppleScript(CMD_V_JXA, [], { language: "JavaScript" });
  } catch {
    throw new Error(
      "Pressing Cmd-V failed. Allow Raycast in System Settings > Privacy & Security > Accessibility (required by the Image paste mode).",
    );
  }
}

export async function pasteScreenshot(file: string, pasteMode: PasteMode): Promise<void> {
  if (pasteMode === "file") {
    await Clipboard.paste({ file });
    return;
  }

  await pastePngImage(file);
}

export async function removeAfterPaste(file: string, pasteMode: PasteMode, afterPaste: AfterPaste): Promise<void> {
  if (afterPaste === "save" || pasteMode === "file") {
    return;
  }

  await unlink(file).catch(() => undefined);
}
