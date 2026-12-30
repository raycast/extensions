import { setTimeout as wait } from "node:timers/promises";
import { tool } from "./lib/droppy";
import { runInBackground } from "./lib/feedback";

type NowPlaying = { nothing_playing: boolean; playing: boolean; title?: string; artist?: string };

export default async function Command() {
  await runInBackground(
    (hud: string) => hud,
    async () => {
      const before = await tool<NowPlaying>("media_now_playing");
      await tool("media_previous");
      // The player takes a moment to report the new track: name it when it has.
      for (let attempt = 0; attempt < 4; attempt++) {
        await wait(350);
        const after = await tool<NowPlaying>("media_now_playing").catch(() => undefined);
        const title = after?.title?.trim();
        if (title && title !== before.title?.trim()) return `Playing ${title}`;
      }
      return "Playing previous track";
    },
  );
}
