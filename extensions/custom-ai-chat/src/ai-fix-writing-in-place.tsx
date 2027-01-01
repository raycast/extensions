import { runInPlaceCommand } from "./lib/command-in-place";

/** No-view command: fix writing in the selection in place, with guarded write-back. */
export default async function Command() {
  await runInPlaceCommand({
    commandId: "fix-writing-in-place",
    commandTitle: "Fix Writing in Place",
    workingTitle: "Checking writing…",
    successTitle: "Replaced with corrected text",
  });
}
