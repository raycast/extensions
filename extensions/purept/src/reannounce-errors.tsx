import { Toast, getPreferenceValues, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  RedactedReannounceResult,
  formatReannounceHUD,
  runPurePTCLI,
} from "./purept-cli.js";
import { redactSensitiveText } from "./redactor.js";

export default async function ReannounceErrorsCommand() {
  const prefs = getPreferenceValues<Preferences>();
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
    await showFailureToast(
      new Error(
        redactSensitiveText(err instanceof Error ? err.message : String(err)),
      ),
      { title: "Re-announce failed" },
    );
  }
}
