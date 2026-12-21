import { status } from "./lib/quick";
import { change } from "./lib/soundbar";

export default async function NightMode() {
  const now = await status("Couldn't reach SoundBar");
  if (!now) return;
  await change(["night", now.switches.night_mode ? "off" : "on"], "Couldn't change night mode");
}
