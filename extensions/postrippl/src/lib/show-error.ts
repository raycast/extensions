import { openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ApiError } from "./api";

/** Says what went wrong, with a way to change the API key when that is it. */
export function showError(error: unknown, title: string) {
  return showFailureToast(error, {
    title,
    ...(error instanceof ApiError && error.status === 401
      ? { primaryAction: { title: "Change API Key", onAction: () => openExtensionPreferences() } }
      : {}),
  });
}
