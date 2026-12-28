import { Toast, getPreferenceValues, showHUD, showToast } from "@raycast/api";
import {
  PurePTPreferences,
  RedactedReannounceResult,
  formatReannounceHUD,
  runPurePTCLI,
} from "./purept-cli.js";
import { redactSensitiveText } from "./redactor.js";

export default async function ReannounceErrorsCommand() {
  const prefs = getPreferenceValues<PurePTPreferences>();
  await showToast({
    style: Toast.Style.Animated,
    title: "Re-announcing errored torrents...",
  });
  try {
    const result = await runPurePTCLI<RedactedReannounceResult>(
      "reannounce",
      ["--errors"],
      {
        cliPath: prefs.cliPath,
        server: prefs.defaultServer,
      },
    );
    await showHUD(formatReannounceHUD(result));
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Re-announce failed",
      message: redactSensitiveText(
        err instanceof Error ? err.message : String(err),
      ),
    });
  }
}
