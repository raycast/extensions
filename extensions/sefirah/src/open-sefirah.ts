import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { launchSefirah } from "./lib/sefirah";

export default async function OpenSefirah() {
  try {
    await launchSefirah();
    await showHUD("Opening Sefirah");
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open Sefirah" });
  }
}
