import { Action, ActionPanel, Icon, List, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { CrosslyError, webUrl } from "./api";

export function tokenSettingsUrl(): string {
  return `${webUrl()}/settings/api/tokens`;
}

/** Toasts an error; a 401 offers to fix the token instead of a bare failure. */
export async function reportError(error: unknown, title = "Something went wrong"): Promise<void> {
  if (error instanceof CrosslyError && error.isAuth) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Invalid Crossly token",
      message: error.message,
      primaryAction: {
        title: "Open Extension Preferences",
        onAction: () => openExtensionPreferences(),
      },
    });
    return;
  }
  await showFailureToast(error, { title });
}

/** The empty view shown in place of a list when its request failed. */
export function ErrorEmptyView({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const auth = error instanceof CrosslyError && error.isAuth;
  const scope = error instanceof CrosslyError && error.status === 403;
  return (
    <List.EmptyView
      icon={auth ? Icon.Key : Icon.Warning}
      title={auth ? "Invalid Crossly Token" : scope ? "Missing Permission" : "Couldn't Load Data"}
      description={
        auth
          ? "Paste a valid Personal Access Token in the extension preferences."
          : scope
            ? `${error.message} Create a token with the scopes listed in the extension preferences.`
            : error.message
      }
      actions={
        <ActionPanel>
          {auth || scope ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : null}
          {onRetry ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} /> : null}
          <Action.OpenInBrowser title="Manage Tokens on Crossly" url={tokenSettingsUrl()} />
        </ActionPanel>
      }
    />
  );
}
