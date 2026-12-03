import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { openOrca } from "./orca.ts";

/** Brings Orca to the front and closes Raycast. A failure keeps Raycast open with its toast. */
export async function openOrcaAndClose(): Promise<void> {
  try {
    await openOrca();
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Orca" });
  }
}
