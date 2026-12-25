import { mbps } from "./lib/model";
import { environment, getPreferenceValues, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { metered, quickReadings, runSpeedTest } from "./lib/raycast/speed";
import { loadPaused } from "./lib/raycast/storage";
import { backgroundTestRuns } from "./lib/settings";

/**
 * Runs a speed test without a window. Started by the user (HUD with the result) or in the background by
 * the menu bar when you join a network, only if automatic speed tests are turned on (silently; the result
 * shows in the menu bar title for 10 minutes).
 */
export default async function Command() {
  const background = environment.launchType === LaunchType.Background;
  // Background runs are automatic speed tests: off unless the user turned them on (each uses about 1 to 2 GB), and
  // never while background checks are paused.
  const setting = getPreferenceValues<Preferences>().autoSpeedTest ?? "off";
  if (!backgroundTestRuns({ background, setting, paused: (await loadPaused()) !== null })) return;
  try {
    const r = await quickReadings();
    // Only a connection known to be unmetered runs without asking; the Speed item in Wi-Fi Status asks first.
    const m = metered(r);
    if (m !== "unmetered") {
      if (!background)
        await showHUD(
          m === "metered"
            ? "Metered connection (hotspot or Low Data Mode): run the test from Wi-Fi Status (Speed) to confirm"
            : "Couldn't tell whether this connection is metered: run the test from Wi-Fi Status (Speed) to confirm",
        );
      return;
    }
    if (!background) await showHUD("Speed test running… the result appears in the menu bar");
    const result = await runSpeedTest(() => undefined, r);
    // The menu bar shows the result in its title: refresh it now, not at its next 2-minute run.
    await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
    if (!background)
      await showHUD(
        `Download ${mbps(result.downloadMbps)}, upload ${mbps(result.uploadMbps)}, bufferbloat ${result.grade ?? "–"}`,
      );
  } catch (error) {
    if (!background) await showFailureToast(error, { title: "Speed test failed" });
  }
}
