import { Clipboard, environment, LaunchType, showHUD, updateCommandMetadata } from "@raycast/api";
import { format, today } from "nepalkit";

/** Also runs in the background, only to keep the date beside the command current. */
export default async function CopyToday() {
  const date = format(today());
  if (environment.launchType !== LaunchType.Background) {
    await Clipboard.copy(date);
    await showHUD(`Copied ${date}`);
  }
  await updateCommandMetadata({ subtitle: date });
}
