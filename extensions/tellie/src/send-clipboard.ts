import { Clipboard } from "@raycast/api";
import { sendToTellie, showNothingToSend, sourceName, tellieURL } from "./tellie";

export default async function Command() {
  const text = (await Clipboard.readText()) ?? "";
  if (!text.trim()) {
    await showNothingToSend("clipboard text");
    return;
  }
  await sendToTellie(tellieURL("send", { text, source: sourceName() }), "Sent to Tellie");
}
