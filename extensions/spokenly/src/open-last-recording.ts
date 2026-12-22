import { showHUD, showInFinder } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { existsSync } from "fs";
import { getLatestEntry } from "./lib/history";

export default async function main() {
  try {
    const entry = getLatestEntry(undefined, (entry) =>
      existsSync(entry.audioPath),
    );
    if (!entry) {
      await showHUD("No recordings yet");
      return;
    }
    await showInFinder(entry.audioPath);
    await showHUD("Revealing last recording");
  } catch (err) {
    await showFailureToast(err, { title: "Could not open recording" });
  }
}
