import { openExtensionPreferences } from "@raycast/api";
import { StandardsRequestError } from "@standards/client";
import { showFailureToast } from "@raycast/utils";

/** What to tell the user: never the raw response body. */
export function describeError(error: unknown): { message: string; needsPreferences: boolean } {
  if (error instanceof StandardsRequestError) {
    if (error.status === 401) return { message: "Your API key was refused.", needsPreferences: true };
    if (error.status === 403) return { message: "Your API key is not allowed to do this.", needsPreferences: true };
    if (error.status === 429)
      return { message: "Too many requests. Wait a minute, then try again.", needsPreferences: false };
    return { message: `Standards answered with an error (${error.status}).`, needsPreferences: false };
  }
  if (error instanceof TypeError) {
    return { message: "Could not reach Standards. Check your connection and API URL.", needsPreferences: true };
  }
  return { message: error instanceof Error ? error.message : String(error), needsPreferences: false };
}

export async function failToast(title: string, error: unknown) {
  const { message, needsPreferences } = describeError(error);
  await showFailureToast(error, {
    title,
    message,
    ...(needsPreferences
      ? { primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() } }
      : {}),
  });
}

/** For `useCachedPromise`: replaces its default toast, which shows the raw error. */
export const loadFailed = (error: Error) => void failToast("Could not load from Standards", error);
