import { hotkey, sr, titleOf } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const s = await sr("skip");
    return s.current ? `⏭ ${titleOf(s.current)}` : "⏭ Skipped. Next set is still downloading";
  });
