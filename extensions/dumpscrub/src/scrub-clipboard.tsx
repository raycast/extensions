import { Clipboard, getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ScrubMode, formatHudSummary, scrubText } from "./lib/scrubber";

export default async function ScrubClipboardCommand() {
  try {
    const preferences = getPreferenceValues<Preferences>();
    const mode: ScrubMode =
      preferences.defaultMode === "mask" ? "mask" : "pseudonymize";

    const text = await Clipboard.readText();
    if (!text || text.trim().length === 0) {
      await showHUD("Clipboard is empty");
      return;
    }

    const result = scrubText(text, mode);
    if (result.totalReplacements === 0) {
      await showHUD("No PII detected in clipboard");
      return;
    }

    await Clipboard.copy(result.scrubbedText);
    await showHUD(formatHudSummary(result));
  } catch (error) {
    await showFailureToast(error, { title: "Failed to scrub clipboard" });
  }
}
