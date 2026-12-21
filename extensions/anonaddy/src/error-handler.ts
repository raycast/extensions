import { Toast, open, openExtensionPreferences, showToast } from "@raycast/api";

import AddyError from "./api/error";

/**
 * Where a new API key can be created.
 */
export const API_KEYS_URL = "https://app.addy.io/settings/api-keys/";

/**
 * The message an {@link AddyError} falls back to when the server sent nothing worth showing.
 */
const GENERIC_MESSAGE = (status: number) => `API Error: ${status}`;

/**
 * The message the server sent with the error, if any.
 */
function serverMessage(error: AddyError): string | undefined {
  return error.message !== GENERIC_MESSAGE(error.status) ? error.message : undefined;
}

export function formatAPIError(error: unknown, defaultTitle = "Operation Failed") {
  if (error instanceof AddyError) {
    switch (error.status) {
      case 401:
        return {
          title: "Invalid API Key",
          message: "Please check your credentials in the extension preferences.",
        };
      case 422:
        return {
          title: "Validation Error",
          message: serverMessage(error) ?? "The request validation failed. Please check your input.",
        };
      case 429:
        return {
          title: defaultTitle,
          message: "You may have reached your account limit or rate limit. Please try again later.",
        };
      default:
        return {
          title: defaultTitle,
          message: serverMessage(error) ?? `${GENERIC_MESSAGE(error.status)}. Please try again.`,
        };
    }
  }

  return {
    title: defaultTitle,
    message: error instanceof Error ? error.message : "An unexpected error occurred.",
  };
}

/**
 * Shows a failed request as a failure toast.
 *
 * Authentication and authorization errors also offer a way out: fixing the API key in the extension
 * preferences, or creating a new one.
 */
export async function showAPIErrorToast(error: unknown, defaultTitle?: string): Promise<void> {
  const { title, message } = formatAPIError(error, defaultTitle);

  const options: Toast.Options = { message, style: Toast.Style.Failure, title };

  if (error instanceof AddyError && (error.status === 401 || error.status === 403)) {
    options.primaryAction = {
      title: "Open Extension Preferences",
      onAction: () => openExtensionPreferences(),
    };
    options.secondaryAction = {
      title: "Create API Key",
      onAction: () => open(API_KEYS_URL),
    };
  }

  await showToast(options);
}
