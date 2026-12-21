import { getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { clock, getStatus, label, resolveCliPath, stopTiming } from "./cli";

type Prefs = { cliPath?: string };

export default async function StopTiming() {
  const cli = resolveCliPath(getPreferenceValues<Prefs>().cliPath);
  try {
    const status = await getStatus(cli);
    const current = status.current;
    if (!current) {
      await showHUD("Not timing");
      return;
    }
    await stopTiming(cli);
    await showHUD(`Stopped: ${label(current)} · ${clock(status.now_ms - current.started_at)}`);
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't stop" });
  }
}
