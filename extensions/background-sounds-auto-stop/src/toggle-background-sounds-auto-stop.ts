import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setTimeout as delay } from "node:timers/promises";
import { readSetting, toggleSetting } from "swift:../swift/setting";

async function toggleAndVerify(): Promise<boolean> {
  const expected = await toggleSetting();
  if (typeof expected !== "boolean") throw new Error("macOS did not return a setting value.");

  // Each Swift invocation is a fresh process. Retry only reads if macOS is still saving.
  for (const wait of [0, 60, 140, 300]) {
    if (wait) await delay(wait);
    const actual = await readSetting();
    if (actual === expected) return actual;
  }
  throw new Error(
    "macOS did not confirm the change. Check Accessibility → Audio → Background Sounds in System Settings.",
  );
}

export default async function Command() {
  let enabled: boolean;
  try {
    enabled = await toggleAndVerify();
  } catch (error) {
    await showFailureToast(error, { title: "Could not confirm Background Sounds Auto-Stop" });
    return;
  }

  const title = enabled ? "Background Sounds Auto-Stop On" : "Background Sounds Auto-Stop Off";
  try {
    await showHUD(title);
  } catch {
    // The change succeeded even if the HUD could not be displayed.
    await showToast({ style: Toast.Style.Success, title });
  }
}
