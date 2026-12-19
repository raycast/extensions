import { hotkey, sr, titleOf } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const s = await sr("toggle");
    return s.playing || s.waiting_for_download ? `▶ Playing: ${titleOf(s.current)}` : "⏸ Paused";
  });
