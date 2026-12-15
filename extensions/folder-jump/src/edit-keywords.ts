import { open } from "@raycast/api";
import { DEFAULT_KEYWORDS } from "./lib/defaults";
import { ensureFile } from "./lib/indexer";
import { prefs } from "./lib/raycast";
import { KEYWORDS_FILE } from "./lib/store";

export default async function Command() {
  await ensureFile(KEYWORDS_FILE, DEFAULT_KEYWORDS);
  await open(KEYWORDS_FILE, prefs().editorApp ?? "com.apple.TextEdit");
}
