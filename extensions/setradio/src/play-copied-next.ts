import { showHUD } from "@raycast/api";
import { copiedVideo, hotkey, sr, titleOf } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const link = await copiedVideo();
    await showHUD("⏳ Fetching the set…");
    const r = await sr("next", [link]);
    return `⏭ Plays next: ${titleOf(r.set)}`;
  });
