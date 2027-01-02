import { Toast, open, openExtensionPreferences, showToast } from "@raycast/api";
import { errorText } from "./cli";
import { EngineNotFoundError } from "./engine";
import { INSTALL_GUIDE } from "./links";

/** What to say when the work is done. Nothing when the result speaks for itself: the toast then goes away. */
type Outcome = { title: string; message?: string } | void;

/** Run `work` behind a toast that shows progress, then the outcome or the error. Returns true on success. */
export async function withToast(doing: string, failed: string, work: () => Promise<Outcome>): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: doing });
  try {
    const outcome = await work();
    if (!outcome) {
      await toast.hide();
      return true;
    }
    toast.style = Toast.Style.Success;
    toast.title = outcome.title;
    toast.message = outcome.message;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = failed;
    toast.message = errorText(error);
    if (error instanceof EngineNotFoundError) {
      toast.primaryAction = error.misconfigured
        ? { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() }
        : { title: "Open Install Guide", onAction: () => open(INSTALL_GUIDE) };
    }
    return false;
  }
}
