import { Clipboard, showHUD } from "@raycast/api";

import { exportForClipboard, removeLegacyCache } from "./api/export";
import { findAssets } from "./api/library";
import type { MediaFilter } from "./api/model";
import { failureLine } from "./failure";

/** Pastes the newest item a media filter shows into the frontmost app, with no window in between. */
export async function pasteLatest(media: MediaFilter, noun: string) {
  removeLegacyCache();
  try {
    const [latest] = await findAssets({ filter: { type: "media", media }, limit: 1 });
    if (!latest) {
      await showHUD(`No ${noun}s in your library`);
      return;
    }
    await Clipboard.paste({ file: await exportForClipboard(latest) });
  } catch (error) {
    // A HUD carries no action: a failure the user can fix shows its title ("Raycast needs Full Disk Access").
    await showHUD(failureLine(error, `Couldn't paste the latest ${noun}`));
  }
}
