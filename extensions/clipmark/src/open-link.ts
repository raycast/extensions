import { Clipboard, closeMainWindow, showHUD } from "@raycast/api";
import { openTrack } from "./adapters/music";
import { openOneDriveItem } from "./adapters/onedrive";
import { openOrganizerItem } from "./adapters/organizer";
import { openPhoto } from "./adapters/photos";
import { contextFromUrl } from "./deeplink";
import { errorMessage, LinkingError } from "./link";

export async function openLink(context: unknown) {
  try {
    const { kind, id, playlistId } = (context ?? {}) as Record<string, unknown>;
    if (kind === "photo") await openPhoto(context);
    else if (kind === "onedrive") await openOneDriveItem(context);
    else if (kind === "track") await openTrack(id, playlistId);
    else if (kind === "note" || kind === "event") await openOrganizerItem(context);
    else throw new LinkingError("This Clipmark URL is invalid.");
  } catch (error) {
    await showHUD(errorMessage(error));
  }
}

export async function openCopiedLink() {
  const text = await Clipboard.readText().catch(() => undefined);
  const context = contextFromUrl(text?.trim() || "");
  if (!context) return showHUD("Copy one URL created by Clipmark first.");
  await closeMainWindow();
  await openLink(context);
}
