import { tool } from "./lib/droppy";
import { runInBackground } from "./lib/feedback";

type NowPlaying = { nothing_playing: boolean; playing: boolean; title?: string; artist?: string };

export default async function Command() {
  await runInBackground(
    (hud: string) => hud,
    async () => {
      const before = await tool<NowPlaying>("media_now_playing");
      // Droppy refuses with "Nothing is playing or paused" when there is no player, and the toast says so.
      await tool("media_play_pause");
      const title = before.title?.trim();
      if (before.playing) return title ? `Paused ${title}` : "Paused";
      return title ? `Playing ${title}` : "Playing";
    },
  );
}
