import { Clipboard, closeMainWindow, showHUD } from "@raycast/api";
import { entries, reportError } from "./pocketry";

export default async function Command() {
  try {
    const [latest] = await entries(["latest"]);
    if (!latest) {
      await showHUD("Pocketry has no text entry to paste");
      return;
    }
    await closeMainWindow();
    await Clipboard.paste(latest.text);
  } catch (error) {
    await reportError(error);
  }
}
