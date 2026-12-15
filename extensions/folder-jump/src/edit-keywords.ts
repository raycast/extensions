import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { DEFAULT_KEYWORDS } from "./lib/defaults";
import { ensureFile } from "./lib/indexer";
import { prefs } from "./lib/raycast";
import { KEYWORDS_FILE } from "./lib/store";

export default async function Command() {
  try {
    await ensureFile(KEYWORDS_FILE, DEFAULT_KEYWORDS);
    await open(KEYWORDS_FILE, prefs().editorApp ?? "com.apple.TextEdit");
  } catch (e) {
    await showFailureToast(e, { title: "Could not open the keywords file", message: KEYWORDS_FILE });
  }
}
