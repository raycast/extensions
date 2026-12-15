import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { DEFAULT_IGNORE } from "./lib/defaults";
import { ensureFile } from "./lib/indexer";
import { prefs } from "./lib/raycast";
import { IGNORE_FILE } from "./lib/store";

export default async function Command() {
  try {
    await ensureFile(IGNORE_FILE, DEFAULT_IGNORE);
    await open(IGNORE_FILE, prefs().editorApp ?? "com.apple.TextEdit");
  } catch (e) {
    await showFailureToast(e, { title: "Could not open the ignore rules", message: IGNORE_FILE });
  }
}
