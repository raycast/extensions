import { Clipboard, showHUD } from "@raycast/api";
import { createMusicLink } from "./music-link";

export default async function Command() {
  const clipboardText = await Clipboard.readText();
  if (!clipboardText?.trim()) {
    await showHUD("Clipboard is empty. Copy a music link first.");
    return;
  }

  const link = createMusicLink(clipboardText);
  if (!link) {
    await showHUD("Copy a supported Spotify, Apple Music, or YouTube link.");
    return;
  }

  await Clipboard.copy(link);
  await showHUD("Music link copied to clipboard");
}
