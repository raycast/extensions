import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { breakMinutes, startBreak, tick } from "./lib/engine";
import { getPendingBreak } from "./lib/storage";
import { formatMinutes } from "./lib/timer";

export default async function Command() {
  try {
    await tick();
    const minutes = (await getPendingBreak())?.minutes ?? breakMinutes();
    await startBreak(minutes);
    await showHUD(`Break started · ${formatMinutes(minutes)}`);
  } catch (error) {
    await showFailureToast(error, { title: "Could not start the break" });
  }
}
