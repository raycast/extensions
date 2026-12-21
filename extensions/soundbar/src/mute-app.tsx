import { LaunchProps } from "@raycast/api";
import { findApp, status } from "./lib/quick";
import { change } from "./lib/soundbar";

/** Mutes the app named, or unmutes it if it is muted. An app SoundBar doesn't know gets SoundBar's own answer. */
export default async function MuteApp(props: LaunchProps<{ arguments: Arguments.MuteApp }>) {
  const typed = props.arguments.app.trim();
  const now = await status("Couldn't reach SoundBar");
  if (!now) return;
  const app = findApp(now.apps, typed);
  const words = app ? [app.id] : typed.split(/\s+/);
  await change([app?.muted ? "unmute" : "mute", ...words], `Couldn't change ${app?.name ?? typed}`);
}
