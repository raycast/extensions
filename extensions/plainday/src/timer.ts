// The Timer row: a command with no window that Raycast runs in the background every minute, to show
// the running timer in its subtitle. Selecting it stops that timer, or opens Start Timer when none
// is running. On a new install, the first press only shows the timer (press.ts). A timer left running
// on an earlier day opens in Obsidian instead: stopping it now would log 12 hours or more, so its end
// time gets typed there, as with ⌘T.
import { LaunchProps, LaunchType, launchCommand, open, showHUD, updateCommandMetadata } from "@raycast/api";
import { withFolds } from "./time-entries/obsidian";
import { countsAsRefresh, press } from "./time-entries/press";
import { noteRowRefreshes, refreshTimer, rowRefreshes, showError, subtitle, vault } from "./time-entries/raycast";
import { VaultError } from "./time-entries/vault";

export default async function Command(props: LaunchProps<{ launchContext?: { asked?: boolean } }>) {
  const v = vault();
  const selected = props.launchType === LaunchType.UserInitiated;
  try {
    const refreshes = await rowRefreshes();
    if (!refreshes && countsAsRefresh(props.launchContext)) await noteRowRefreshes();
    const timer = v.running();
    if (!selected) {
      await updateCommandMetadata({ subtitle: subtitle(timer) });
      return;
    }
    const does = press(timer, refreshes);
    if (!timer || does === "start") {
      await updateCommandMetadata({ subtitle: subtitle(null) });
      await launchCommand({ name: "start-timer", type: LaunchType.UserInitiated });
      return;
    }
    if (does === "open") {
      await open(v.url(timer.path));
      await showHUD(`${timer.task} has been running since ${timer.start}: type its end time`);
      return;
    }
    if (does === "show") {
      await updateCommandMetadata({ subtitle: subtitle(timer) });
      // Without the task: Raycast cuts a long message off, and the row names it
      await showHUD("Still running. Select Timer again to stop it");
      return;
    }
    const summary = await withFolds(v.root, () => v.stop(timer));
    await updateCommandMetadata({ subtitle: subtitle(v.running()) });
    await showHUD(summary);
  } catch (error) {
    if (!selected) {
      await updateCommandMetadata({
        subtitle: `⚠ ${error instanceof VaultError ? error.message : "Couldn't read the vault"}`,
      });
      return;
    }
    await showError(v, error);
    await refreshTimer();
  }
}
