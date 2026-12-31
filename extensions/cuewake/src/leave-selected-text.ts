import { getSelectedText, showHUD } from "@raycast/api";
import { sendToCuewake } from "./link";

/** Select a line in any app, run this, and that line waits right there for when you come back. */
export default async function Command() {
  let text = "";
  try {
    text = (await getSelectedText()).trim();
  } catch {
    // Nothing selected, or the app doesn't share its selection.
  }
  if (!text) {
    await showHUD("Select some text first");
    return;
  }
  await sendToCuewake("leave", text);
}
