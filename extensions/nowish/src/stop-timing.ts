import { getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { resolveCliPath, stopAndDescribe } from "./cli";

export default async function StopTiming() {
  const cli = resolveCliPath(getPreferenceValues<Preferences>().cliPath);
  try {
    await showHUD(await stopAndDescribe(cli));
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't stop" });
  }
}
