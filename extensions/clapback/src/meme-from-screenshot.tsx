import { LaunchType, closeMainWindow, launchCommand, showHUD } from "@raycast/api";
import { captureScreen } from "./image";

/** Hides Raycast, lets you select part of the screen, then opens the meme grid for it. */
export default async function Command() {
  await closeMainWindow();
  let file: string | null;
  try {
    file = await captureScreen();
  } catch (e) {
    await showHUD(`Couldn't take a screenshot: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  if (!file) {
    await showHUD("No screenshot taken");
    return;
  }
  try {
    await launchCommand({ name: "meme-from-clipboard", type: LaunchType.UserInitiated, context: { file } });
  } catch {
    // launchCommand throws if Make Meme from Clipboard is disabled; the screenshot is still on disk for next time.
    await showHUD("Turn on Make Meme from Clipboard in Raycast's settings to see the memes");
  }
}
