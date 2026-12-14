import { Clipboard, closeMainWindow, showHUD } from "@raycast/api";
import { entries, reportError, sharedCharacterLimit } from "./pocketry";

export default async function Command() {
  try {
    const [latest] = await entries(["latest"]);
    if (!latest) {
      await showHUD("Pocketry has no text entry to paste");
      return;
    }
    await closeMainWindow();
    await Clipboard.paste(latest.text);
    if (latest.truncated) {
      await showHUD(`Pasted the first ${sharedCharacterLimit.toLocaleString("en-US")} characters of a longer entry`);
    }
  } catch (error) {
    await reportError(error);
  }
}
