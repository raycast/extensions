import { Toast, openExtensionPreferences, popToRoot, showHUD, showToast } from "@raycast/api";
import { QuickAddError, quickAdd } from "./api";
import type { QuickAdd } from "./api";

/**
 * Sends one quick add and says how it went. True when it was added (Raycast then closes);
 * false leaves the form as it was, so nothing typed is lost. Never tried twice by itself.
 */
export async function send(body: QuickAdd, doing: string, done: string): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: doing });
  try {
    await quickAdd(body);
    await toast.hide();
    await showHUD(done);
    await popToRoot({ clearSearchBar: true });
    return true;
  } catch (caught) {
    const problem = caught instanceof QuickAddError ? caught : new QuickAddError("Something went wrong. Try again.");
    toast.style = Toast.Style.Failure;
    toast.title = "Not added yet";
    toast.message = problem.message;
    if (problem.keyProblem) {
      toast.primaryAction = { title: "Open Extension Settings", onAction: () => openExtensionPreferences() };
    }
    return false;
  }
}
