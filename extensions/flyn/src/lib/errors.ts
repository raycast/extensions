import { Toast, open, showToast } from "@raycast/api";
import { FlynApiError } from "./flyn-api";
import { FlynOAuthError } from "./oauth-core";

export function errorMessage(error: unknown): string {
  if (error instanceof FlynApiError || error instanceof FlynOAuthError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Try again.";
}

/** A failure toast, with an Upgrade action when the fix is a paid Flyn plan. */
export async function showFlynError(error: unknown, title = "Flyn request failed"): Promise<void> {
  const options: Toast.Options = { style: Toast.Style.Failure, title, message: errorMessage(error) };
  if (error instanceof FlynApiError && error.isUpgradeRequired) {
    const link = error.upgradeLink;
    options.primaryAction = { title: "See Flyn Plans", onAction: () => open(link) };
  }
  await showToast(options);
}
