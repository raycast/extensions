import { Clipboard, showHUD } from "@raycast/api";

import { exportForClipboard, removeLegacyCache } from "./api/export";
import { findAssets } from "./api/library";

export default async function Command() {
  removeLegacyCache();
  try {
    const [latest] = await findAssets({ filter: { type: "media", media: "photos" }, limit: 1 });
    if (!latest) {
      await showHUD("No photos in your library");
      return;
    }
    await Clipboard.paste({ file: await exportForClipboard(latest) });
  } catch (error) {
    await showHUD(`Couldn't paste the latest photo: ${error instanceof Error ? error.message : String(error)}`);
  }
}
