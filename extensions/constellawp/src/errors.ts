import { LaunchType, Toast, launchCommand, open, openExtensionPreferences, showToast } from "@raycast/api";
import { markNeedsReconnect, type Account } from "./accounts";
import { isApiError, type ApiError } from "./api/client";
import { apiTokensUrl, billingUrl, storageUrl } from "./urls";

/** What an action was trying to do, to word a refusal: "This token can't run updates." */
export type ActionVerb = "back up sites" | "run updates" | "update the agent" | "refresh sites" | "retry jobs";

/** A short explanation of an error, for a toast or an empty view. */
export function describeError(error: unknown, verb?: ActionVerb): { title: string; message: string } {
  if (!isApiError(error)) {
    return { title: "Something Went Wrong", message: error instanceof Error ? error.message : String(error) };
  }

  switch (error.code) {
    case "token_expired":
      return { title: "Token Expired", message: "This API token has expired. Renew it, or create a new one." };
    case "unauthenticated":
      return {
        title: "Token Refused",
        message: "ConstellaWP refused this API token. It may have been revoked: create a new one.",
      };
    case "missing_ability":
      return {
        title: "Missing Access",
        message: verb
          ? `This token can't ${verb}. Create one with the "Read and maintenance" access.`
          : "This token doesn't have the access this needs. Create a token with more access.",
      };
    case "plan_required":
      return { title: "Paid Plan Required", message: error.message };
    case "site_busy":
      return { title: "Already Running on This Site", message: error.message };
    case "action_quota_reached":
      return { title: "Hourly Limit Reached", message: error.message };
    case "backup_choice_required":
      // The extension always says whether to back up first: this is its own defect.
      return {
        title: "Extension Error",
        message: "The extension didn't say whether to back up first. Please report this problem.",
      };
  }

  switch (error.status) {
    case 401:
      return {
        title: "Token Refused",
        message: "ConstellaWP refused this API token. It may have expired or been revoked: create a new one.",
      };
    case 403:
      return { title: "Access Denied", message: error.message };
    case 404:
      return { title: "Not Found", message: "This is no longer available. Reload the list." };
    case 409:
    case 422:
      return { title: "Not Possible Right Now", message: error.message };
    case 429:
      return {
        title: "Too Many Requests",
        message: error.retryAfter
          ? `ConstellaWP asks to wait ${error.retryAfter} seconds before trying again.`
          : "ConstellaWP asks to wait a moment before trying again.",
      };
    default:
      return { title: error.status >= 500 ? "ConstellaWP Error" : "Request Failed", message: error.message };
  }
}

function openAccountSettings(account: Account): Promise<void> {
  if (account.source === "preferences") return openExtensionPreferences();
  return launchCommand({ name: "manage-accounts", type: LaunchType.UserInitiated });
}

function isTokenProblem(error: ApiError): boolean {
  return error.status === 401 || error.code === "missing_ability";
}

/** Whether a request may be sent again with the same Idempotency-Key. */
export function isNetworkFailure(error: unknown): boolean {
  return isApiError(error) && (error.code === "network_error" || error.code === "timeout");
}

export interface ErrorToastOptions {
  title?: string;
  verb?: ActionVerb;
  /** Offered as "Try Again" after a network failure. */
  retry?: () => void;
  /** Reload the list after a 404. */
  onNotFound?: () => void;
  /** Reuse this toast instead of showing a new one. */
  toast?: Toast;
}

/**
 * Show a failure toast for an error met while acting for `account`, with the
 * action that fixes it when there is one. A refused token marks the account as
 * needing a new one; the token itself is kept.
 */
export async function showErrorToast(
  error: unknown,
  account: Account | undefined,
  titleOrOptions?: string | ErrorToastOptions,
): Promise<void> {
  const options: ErrorToastOptions =
    typeof titleOrOptions === "string" ? { title: titleOrOptions } : (titleOrOptions ?? {});
  const { title: reason, message } = describeError(error, options.verb);
  const toastOptions: Toast.Options = { style: Toast.Style.Failure, title: options.title ?? reason, message };

  if (isApiError(error) && account) {
    if (isTokenProblem(error) || error.status === 403) {
      if (error.code === "plan_required") {
        toastOptions.primaryAction = { title: "Open Billing", onAction: () => open(billingUrl(account)) };
      } else if (isTokenProblem(error)) {
        toastOptions.primaryAction = { title: "Open API Tokens", onAction: () => open(apiTokensUrl(account)) };
        toastOptions.secondaryAction = {
          title: account.source === "preferences" ? "Open Extension Preferences" : "Manage Accounts",
          onAction: () => openAccountSettings(account),
        };
      }
    } else if (error.code === "no_backup_destination") {
      toastOptions.primaryAction = { title: "Open Storage Settings", onAction: () => open(storageUrl(account)) };
    } else if (error.status === 404 && options.onNotFound) {
      toastOptions.message = "This site is no longer available.";
      options.onNotFound();
    }

    if (error.status === 401) await markNeedsReconnect(account).catch(() => undefined);
  }

  if (options.retry && isNetworkFailure(error)) {
    const retry = options.retry;
    toastOptions.primaryAction = { title: "Try Again", onAction: () => retry() };
  }

  if (options.toast) {
    Object.assign(options.toast, toastOptions);
    return;
  }
  await showToast(toastOptions);
}
