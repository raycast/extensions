import { Toast, getPreferenceValues, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { RedactedTurtleModeResult, runPurePTCLI } from "./purept-cli.js";
import { redactSensitiveText } from "./redactor.js";

export default async function ToggleTurtleCommand() {
  const prefs = getPreferenceValues<Preferences>();
  await showToast({
    style: Toast.Style.Animated,
    title: "Toggling PurePT Turtle Mode...",
  });
  try {
    const result = await runPurePTCLI<RedactedTurtleModeResult>(
      "turtle",
      ["toggle"],
      {
        cliPath: prefs.cliPath,
        server: prefs.defaultServer,
      },
    );
    const state = result.isEnabled ? "Enabled" : "Disabled";
    await showHUD(
      `PurePT (${result.serverName}): Turtle Mode ${state} (↓ ${result.altSpeedDownKBps} · ↑ ${result.altSpeedUpKBps} KB/s)`,
    );
  } catch (err) {
    await showFailureToast(
      new Error(
        redactSensitiveText(err instanceof Error ? err.message : String(err)),
      ),
      { title: "Failed to toggle Turtle Mode" },
    );
  }
}
