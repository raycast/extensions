import { getSelectedText } from "@raycast/api";
import { sendToTellie, showNothingToSend, sourceName, tellieURL } from "./tellie";

export default async function Command() {
  let text = "";
  try {
    text = await getSelectedText();
  } catch {
    text = "";
  }
  if (!text.trim()) {
    await showNothingToSend("selected text");
    return;
  }
  await sendToTellie(tellieURL("send", { text, source: sourceName() }), "Sent to Tellie");
}
