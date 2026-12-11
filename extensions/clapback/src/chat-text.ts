// The screenshot's words for /analyze's chat_text, read on this Mac with Apple Vision (assets/ocr.js), the way the
// iPhone app does (ios/Shared/ChatText.swift). The Worker uses them only to search its template library (including
// trending templates) for ones that fit the chat; the screenshot itself still goes to the model for the captions.
// If reading fails, memes are made without chat_text.

import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** The cleaned words of the picture, or undefined if reading fails or finds no text. Usually takes 0.2–0.7s. */
export async function readChatText(imagePath: string): Promise<string | undefined> {
  try {
    const script = join(environment.assetsPath, "ocr.js");
    const { stdout } = await run("/usr/bin/osascript", ["-l", "JavaScript", script, imagePath], {
      timeout: 8000,
      maxBuffer: 4_000_000,
    });
    return clean(stdout.split("\n")) || undefined;
  } catch (e) {
    console.error("chat text: reading failed", e);
    return undefined;
  }
}

// Same rules as the app's ChatText.clean: drop the clock, "iMessage"/"Delivered" labels, contact names and symbols.
// Plus a few the Mac's Vision reads off a screenshot: "¡Message", "Today 9:12 AM", the status bar's "5G".
const NOISE =
  /^(\d{1,2}:\d{2}( ?[AP]M)?|.?message|text message|delivered|read( \d.*)?|(today|yesterday)( \d{1,2}:\d{2}( ?[AP]M)?)?|now|\d?G|LTE|\W*)$/i;
/** A contact name on its own line ("Alex", "Mike (Work)"): it skews the search toward templates named after people. */
const NAME = /^[A-Z][a-z]+( \([^)]*\)| [A-Z][a-z]+)?$/;
const KEEP = new Set(["same", "lol", "what", "why", "okay", "sure", "wait", "stop", "nope", "yes", "no"]);

export function clean(lines: string[]): string {
  return lines
    .map((l) => l.trim())
    .filter((l) => l.length > 1 && !NOISE.test(l) && (!NAME.test(l) || KEEP.has(l.toLowerCase())))
    .join(" / ")
    .slice(0, 2000);
}
