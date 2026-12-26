import { Clipboard, getSelectedText, showHUD } from "@raycast/api";
import { showFailure } from "./lib/toast.ts";
import { loadYomli } from "./lib/yomli.ts";

export default async function command(): Promise<void> {
  try {
    // Raycast rejects when nothing is selected.
    const selected = await getSelectedText().catch(() => "");
    const fromSelection = selected.trim() !== "";
    const text = fromSelection ? selected : ((await Clipboard.readText()) ?? "");
    if (!text.trim()) return await showHUD("Select some text first");

    const { engine } = await loadYomli();
    const arabic = engine.transliterate(text);
    if (arabic === text) return await showHUD("Nothing to transliterate");

    await Clipboard.paste(arabic);
    await showHUD(fromSelection ? "Transliterated selection" : "Transliterated from the clipboard");
  } catch (error) {
    await showFailure("Could Not Transliterate", error);
  }
}
