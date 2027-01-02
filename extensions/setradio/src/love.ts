import { hotkey, sr, titleOf } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const r = await sr("love");
    return `♥ Loved ${titleOf(r.loved)}`;
  });
