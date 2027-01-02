import { openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ApiError } from "./api";

export function isKeyRefused(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** Says what went wrong, with a way to change the API key when that is it. */
export function showError(error: unknown, title: string) {
  return showFailureToast(error, {
    title,
    ...(isKeyRefused(error)
      ? { primaryAction: { title: "Change API Key", onAction: () => openExtensionPreferences() } }
      : {}),
  });
}
