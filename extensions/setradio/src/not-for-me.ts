import { hotkey, sr, titleOf } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const r = await sr("ban");
    return `🚫 Never again: ${titleOf(r.banned)}`;
  });
