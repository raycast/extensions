import { LaunchType, closeMainWindow, launchCommand, showHUD } from "@raycast/api";
import { captureScreen } from "./image";

/** Hides Raycast, lets you select part of the screen, then opens the meme grid for it. */
export default async function Command() {
  await closeMainWindow();
  const file = await captureScreen();
  if (!file) {
    await showHUD("No screenshot taken");
    return;
  }
  await launchCommand({ name: "meme-from-clipboard", type: LaunchType.UserInitiated, context: { file } });
}
