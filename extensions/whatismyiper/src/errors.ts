import { open, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { ApiError, links } from "./api";

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Failure toast. A rate limit or a bad key offers the fix right on the toast. */
export async function showApiError(error: unknown, title = "Lookup failed") {
  const status = error instanceof ApiError ? error.status : 0;
  const options: Toast.Options = { style: Toast.Style.Failure, title, message: errorText(error) };
  if (status === 429) {
    options.primaryAction = { title: "Get Free API Key", onAction: () => open(links.api) };
    options.secondaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
  } else if (status === 401) {
    options.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
  }
  await showToast(options);
}
