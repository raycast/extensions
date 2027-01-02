import { environment, LaunchType } from "@raycast/api";
import { oneAtATime } from "./recent";
import { ask, perform, send, showBesideName } from "./sonora";

type Labels = { on: string; off: string };

/** Switches a Sonora setting, or in the background only shows its state next to the command's name. */
export async function toggle(
  setting: "mute" | "shuffle" | "like",
  messages: Labels,
  states: Labels = { on: "On", off: "Off" },
) {
  const showState = (on: boolean) => showBesideName(on ? states.on : states.off);
  if (environment.launchType === LaunchType.Background) {
    // Sonora may be closed, or the song can't be liked, which isn't worth a message here.
    await ask<boolean>(setting).then(showState, () => showBesideName());
    return;
  }
  await perform(async () => {
    const on = await oneAtATime(setting, async () => {
      const on = !(await ask<boolean>(setting));
      await send(setting, on ? "on" : "off");
      return on;
    });
    await showState(on);
    return on ? messages.on : messages.off;
  });
}
