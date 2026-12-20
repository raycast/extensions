import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createNewTab } from "./dia";
import { toAutomationError } from "./find-tab";

export default async function Command() {
  try {
    await closeMainWindow();
    await createNewTab();
  } catch (error) {
    await showFailureToast(toAutomationError(error), { title: "Could not open a new Dia tab" });
  }
}
