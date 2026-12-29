import { hotkey, sr } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const r = await sr("save");
    return r.song ? `✓ Saved ${r.song}` : "✓ Saved this moment (no song name known)";
  });
