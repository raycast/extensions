import { LaunchProps } from "@raycast/api";
import { findApp, status, wrong } from "./lib/quick";
import { change } from "./lib/soundbar";

/** Words SoundBar's command reads as every app, which this command must never pass on. */
const EVERY_APP = ["all", "everything"];

/** Mutes the app named, or unmutes it if it is muted. An app SoundBar doesn't know gets SoundBar's own answer. */
export default async function MuteApp(props: LaunchProps<{ arguments: Arguments.MuteApp }>) {
  const typed = props.arguments.app.trim();
  if (EVERY_APP.includes(typed.toLowerCase())) return wrong("To mute every app, use Mute or Unmute Every App");
  const now = await status("Couldn't reach SoundBar");
  if (!now) return;
  const app = findApp(now.apps, typed);
  const words = app ? [app.id] : typed.split(/\s+/);
  await change([app?.muted ? "unmute" : "mute", ...words], `Couldn't change ${app?.name ?? typed}`);
}
