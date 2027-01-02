import { Toast, open, showToast } from "@raycast/api";
import { SITE } from "./places";

/** Opens a Life OS page in the browser, and says so when it can't. */
export async function openPage(name: string, path: string) {
  try {
    await open(`${SITE}${path}`);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: `Could not open ${name}`,
      message: "Check your default browser and try again.",
    });
  }
}
