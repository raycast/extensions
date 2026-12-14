import { DroppyError, tool } from "./lib/droppy";
import { runInBackground } from "./lib/feedback";

/** The `stay_awake` part of `timers_status`. */
type StayAwake = { available: boolean; active: boolean };

export default async function Command() {
  await runInBackground(
    (hud: string) => hud,
    async () => {
      const status = await tool<{ stay_awake: StayAwake }>("timers_status");
      const stayAwake = status.stay_awake;
      if (!stayAwake?.available) {
        throw new DroppyError("unavailable", "Stay Awake is off in Droppy's Droplet Store.");
      }
      if (stayAwake.active) {
        await tool("stay_awake_stop");
        return "Stay Awake is off";
      }
      // No minutes: Droppy keeps the Mac awake until stopped, in the mode the user last picked.
      await tool("stay_awake_start");
      return "Your Mac stays awake";
    },
  );
}
