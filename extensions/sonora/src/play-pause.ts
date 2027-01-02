import { oneAtATime } from "./recent";
import { ask, Current, performPlayback, Queue, send } from "./sonora";

export default () =>
  performPlayback(
    () =>
      oneAtATime("playing", async () => {
        const current = await ask<Current | null>("current");
        // With no song loaded, Sonora can only start the last queue over.
        if (!current && !(await ask<Queue>("queue")).previous.length) throw new Error("Nothing to play");
        const playing = current?.state === "playing" || current?.state === "loading";
        await send(playing ? "pause" : "play");
        return playing ? "Paused" : "Playing";
      }),
    ["now-playing"],
  );
