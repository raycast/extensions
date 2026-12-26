import { runInPlaceCommand } from "./lib/command-in-place";

/** No-view command: rewrite the selection in place, with guarded write-back. */
export default async function Command() {
  await runInPlaceCommand({
    commandId: "rewrite-in-place",
    commandTitle: "Rewrite in Place",
    workingTitle: "Rewriting…",
    successTitle: "Replaced with rewrite",
  });
}
