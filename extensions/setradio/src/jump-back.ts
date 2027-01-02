import { formatDuration } from "./lib/cli";
import { hotkey, sr } from "./lib/setradio";

export default () =>
  hotkey(async () => {
    const s = await sr("jump", [-300]);
    return `⏪ ${formatDuration(s.current?.position_s)} / ${formatDuration(s.current?.duration_s)}`;
  });
