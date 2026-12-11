import { Clipboard, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { orbCli } from "./cli";

export default async function Command() {
  try {
    await Clipboard.copy(await orbCli());
    await showHUD("Copied orb-cli path");
  } catch (error) {
    await showFailureToast(error, { title: "Could not find orb-cli" });
  }
}
