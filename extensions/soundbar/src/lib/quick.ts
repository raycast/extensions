import { showHUD } from "@raycast/api";
import { showFailure, soundbar } from "./soundbar";
import { AppSound, Status } from "./types";

/** The app a typed name means, found the way SoundBar finds it: the bundle identifier, the whole name, its start, then any part. */
export function findApp(apps: AppSound[], typed: string): AppSound | undefined {
  const needle = typed.trim().toLowerCase();
  if (!needle) return undefined;
  return (
    apps.find((app) => app.id.toLowerCase() === needle) ??
    apps.find((app) => app.name.toLowerCase() === needle) ??
    apps.find((app) => app.name.toLowerCase().startsWith(needle)) ??
    apps.find((app) => app.name.toLowerCase().includes(needle))
  );
}

/** Reads the mixer, for a command that turns something on or off depending on how it is now. */
export async function status(failed: string): Promise<Status | undefined> {
  try {
    return await soundbar<Status>(["status"]);
  } catch (error) {
    await showFailure(error, failed);
    return undefined;
  }
}

/** Shows a short line when what was typed isn't something SoundBar takes. */
export async function wrong(text: string) {
  await showHUD(text);
}
