import { open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchTags } from "./things";

const AUTOMATION_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";
export const openAutomationSettings = () => open(AUTOMATION_SETTINGS);
export const READ_ERROR_TITLE = "Couldn't read Things tags";
export const READ_ERROR_HINT =
  "Check that Things 3 is installed and that Raycast may control it in System Settings → Privacy & Security → Automation.";

// Shared by every command and pushed list: one cache, so a change made in one shows up in the others.
export function useTags() {
  return useCachedPromise(fetchTags, [], {
    failureToastOptions: {
      title: READ_ERROR_TITLE,
      primaryAction: { title: "Open Automation Settings", onAction: openAutomationSettings },
    },
  });
}
