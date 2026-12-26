import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { CrosslyError, webUrl } from "./api";

export function tokenSettingsUrl(): string {
  return `${webUrl()}/settings/api/tokens`;
}

/** True when the error is fixed in the extension preferences: a bad token or an unusable Crossly URL. */
function isPreferencesError(error: unknown): error is CrosslyError {
  return error instanceof CrosslyError && (error.isAuth || error.isBaseUrl);
}

/** Toasts an error; a token or URL problem offers to open the extension preferences instead of a bare failure. */
export async function reportError(error: unknown, title = "Something went wrong"): Promise<void> {
  if (isPreferencesError(error)) {
    await showFailureToast(error, {
      title: error.isAuth ? "Invalid Crossly token" : "Invalid Crossly URL",
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }
  await showFailureToast(error, { title });
}

/** The empty view shown in place of a list when its request failed. */
export function ErrorEmptyView({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const auth = error instanceof CrosslyError && error.isAuth;
  const badUrl = error instanceof CrosslyError && error.isBaseUrl;
  const scope = error instanceof CrosslyError && error.status === 403;
  return (
    <List.EmptyView
      icon={auth ? Icon.Key : badUrl ? Icon.Lock : Icon.Warning}
      title={
        auth
          ? "Invalid Crossly Token"
          : badUrl
            ? "Invalid Crossly URL"
            : scope
              ? "Missing Permission"
              : "Couldn't Load Data"
      }
      description={
        auth
          ? "Paste a valid Personal Access Token in the extension preferences."
          : scope
            ? `${error.message} Create a token with the scopes listed in the extension preferences.`
            : error.message
      }
      actions={
        <ActionPanel>
          {auth || badUrl || scope ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : null}
          {onRetry ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} /> : null}
          <Action.OpenInBrowser title="Manage Tokens on Crossly" url={tokenSettingsUrl()} />
        </ActionPanel>
      }
    />
  );
}
