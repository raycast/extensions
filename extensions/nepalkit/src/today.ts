import { Clipboard, environment, LaunchType, showHUD, updateCommandMetadata } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { format, today } from "nepalkit";

/** Also runs in the background, only to keep the date beside the command current. */
export default async function CopyToday() {
  const isBackground = environment.launchType === LaunchType.Background;
  try {
    const date = format(today());
    await updateCommandMetadata({ subtitle: date });
    if (isBackground) return;
    await Clipboard.copy(date);
    await showHUD(`Copied ${date}`);
  } catch (error) {
    // A background run can't show a toast. The next one tries again.
    if (!isBackground) await showFailureToast(error, { title: "Couldn't copy today's Nepali date" });
  }
}
