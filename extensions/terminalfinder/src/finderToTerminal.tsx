import { Toast, getPreferenceValues, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { buildTerminalAppleScript } from "./launcher";
import { runAppleScript } from "./utils";

export default async () => {
  const { openInNewWindow } = getPreferenceValues<Preferences>();
  const { script, args } = buildTerminalAppleScript({ kind: "finder" }, Boolean(openInNewWindow));

  try {
    const result = await runAppleScript(script, args);
    await showToast(Toast.Style.Success, "Done", result);
  } catch (err) {
    await showFailureToast(err);
  }
};
