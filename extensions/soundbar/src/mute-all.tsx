import { status } from "./lib/quick";
import { change } from "./lib/soundbar";

export default async function MuteAll() {
  const now = await status("Couldn't reach SoundBar");
  if (!now) return;
  await change([now.everything_muted ? "unmute" : "mute", "all"], "Couldn't change every app");
}
