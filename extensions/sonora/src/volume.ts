import { environment, launchCommand, LaunchProps, LaunchType } from "@raycast/api";
import { ask, perform, send, showBesideName } from "./sonora";

/** Shows the level next to the command's name in Raycast. */
async function showLevel() {
  const level = `${await ask<number>("volume")}%`;
  await showBesideName(level);
  return level;
}

/** Reads "50", "50%", "+5" or "-5". */
function parse(text: string) {
  const match = /^([+-]?)(\d{1,3})%?$/.exec(text.trim());
  if (!match || Number(match[2]) > 100) throw new Error("Enter 0 to 100, or a step like +5 or -5");
  return `${match[1]}${Number(match[2])}`;
}

export default async function Volume({ arguments: { level } }: LaunchProps<{ arguments: { level?: string } }>) {
  if (environment.launchType === LaunchType.Background) {
    // Sonora may be closed, which isn't worth a message here.
    await showLevel().catch(() => showBesideName());
    return;
  }
  await perform(async () => {
    if (level?.trim()) await send("volume", parse(level));
    return `Volume ${await showLevel()}`;
  });
  // Setting a level also unmutes, which Toggle Mute shows. It fails if that command is disabled.
  await launchCommand({ name: "toggle-mute", type: LaunchType.Background }).catch(() => {});
}
