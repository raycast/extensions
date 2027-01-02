import { showHUD } from "@raycast/api";
import { copiedSteerLink, hotkey, seedMessage, sr } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const link = await copiedSteerLink();
    await showHUD("🧭 Steering…");
    return seedMessage(await sr("seed", [link]));
  });
