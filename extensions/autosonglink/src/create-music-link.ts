import { Clipboard, showHUD } from "@raycast/api";
import { createMusicLink } from "./music-link";

export default async function Command() {
  let clipboardText: string | undefined;
  try {
    clipboardText = await Clipboard.readText();
  } catch {
    await showHUD("Could not read the clipboard. Try again.");
    return;
  }

  if (!clipboardText?.trim()) {
    await showHUD("Clipboard is empty. Copy a music link first.");
    return;
  }

  const link = createMusicLink(clipboardText);
  if (!link) {
    await showHUD("Copy a supported Spotify, Apple Music, or YouTube link.");
    return;
  }

  try {
    await Clipboard.copy(link);
  } catch {
    await showHUD("Could not copy the music link. Try again.");
    return;
  }

  await showHUD("Music link copied to clipboard");
}
