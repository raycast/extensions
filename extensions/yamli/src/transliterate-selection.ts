import { Clipboard, getSelectedText, showHUD } from "@raycast/api";
import { showFailure } from "./lib/toast.ts";
import { loadYomli } from "./lib/yomli.ts";

export default async function command(): Promise<void> {
  let text: string;
  try {
    text = await getSelectedText();
  } catch (error) {
    // Raycast rejects alike when nothing is selected and when the selection cannot be read,
    // so the clipboard is no stand-in: its text could replace a selection nobody meant to lose.
    return await showFailure("Could Not Read the Selected Text", error);
  }
  try {
    if (!text.trim()) return await showHUD("Select some text first");

    const { engine } = await loadYomli();
    const arabic = engine.transliterate(text);
    if (arabic === text) return await showHUD("Nothing to transliterate");

    await Clipboard.paste(arabic);
    await showHUD("Transliterated selection");
  } catch (error) {
    await showFailure("Could Not Transliterate", error);
  }
}
