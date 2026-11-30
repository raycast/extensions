import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { callApi, ensureInstalled } from "./linkerbell";

export default async function Command() {
  try {
    if (!(await ensureInstalled())) return;
    await callApi("settings");
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "LinkerBell's settings didn't open" });
  }
}
