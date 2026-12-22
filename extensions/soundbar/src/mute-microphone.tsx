import { status } from "./lib/quick";
import { change } from "./lib/soundbar";

export default async function MuteMicrophone() {
  const now = await status("Couldn't reach SoundBar");
  if (!now) return;
  await change(["mic", now.input.muted ? "unmute" : "mute"], "Couldn't change the microphone");
}
