// The screenshot's words for /analyze's chat_text, read on this Mac with Apple Vision (OCR_SCRIPT), the way the
// iPhone app does (ios/Shared/ChatText.swift). The Worker uses them only to search its template library (including
// trending templates) for ones that fit the chat; the screenshot itself still goes to the model for the captions.
// If reading fails, memes are made without chat_text.

import { runAppleScript } from "@raycast/utils";

// JavaScript for Automation, run by the system's osascript, which is signed: no compiler and no first-launch approval.
// Nothing is uploaded for this step. Fast recognition, as on the phone: the template search only needs the gist, and
// the accurate model makes the first read wait minutes while the Neural Engine compiles it. Fast mode scores 0.5 for
// text it read and 0.3 for guesses (outlined meme captions read as "Jmfftg Q@g"), so those are left out.
// -> the recognized lines, top to bottom, one per line
const OCR_SCRIPT = `
ObjC.import("Vision");

function run(argv) {
  const handler = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(argv[0]), $({}));
  const req = $.VNRecognizeTextRequest.alloc.init;
  req.recognitionLevel = 1; // VNRequestTextRecognitionLevelFast
  req.usesLanguageCorrection = true;
  if (!handler.performRequestsError($([req]), Ref())) throw new Error("can't read image");
  const lines = [];
  const results = req.results;
  for (let i = 0; i < results.count; i++) {
    const top = results.objectAtIndex(i).topCandidates(1);
    if (top.count === 0) continue;
    const best = top.objectAtIndex(0);
    if (best.confidence >= 0.4) lines.push(best.string.js);
  }
  return lines.join("\\n");
}
`;

/** The cleaned words of the picture, or undefined if reading fails or finds no text. Usually takes 0.2–0.7s. */
export async function readChatText(imagePath: string): Promise<string | undefined> {
  try {
    const stdout = await runAppleScript(OCR_SCRIPT, [imagePath], { language: "JavaScript", timeout: 8000 });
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
