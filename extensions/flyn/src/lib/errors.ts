import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { FlynApiError } from "./flyn-api";
import { FlynOAuthError } from "./oauth-core";

export function errorMessage(error: unknown): string {
  if (error instanceof FlynApiError || error instanceof FlynOAuthError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Try again.";
}

/** A failure toast, with an Upgrade action when the fix is a paid Flyn plan. */
export async function showFlynError(error: unknown, title = "Flyn request failed"): Promise<void> {
  const upgradeLink = error instanceof FlynApiError && error.isUpgradeRequired ? error.upgradeLink : null;
  await showFailureToast(error, {
    title,
    message: errorMessage(error),
    ...(upgradeLink ? { primaryAction: { title: "See Flyn Plans", onAction: () => open(upgradeLink) } } : {}),
  });
}
