import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { SignInCancelledError } from "./auth";
import { PreferenceError } from "./platform-api";

export function usePlatformList<T, Args extends unknown[]>(
  load: (...args: Args) => Promise<T>,
  args: Args,
  errorTitle: string,
  searchBarAccessory?: List.Props["searchBarAccessory"],
) {
  const { data, error, isLoading, revalidate } = usePromise(load, args, {
    async onError(error) {
      if (!(error instanceof SignInCancelledError)) {
        await showFailureToast(error, { title: errorTitle });
      }
    },
  });

  if (!error || isLoading) {
    return { data, isLoading, revalidate };
  }

  const cancelled = error instanceof SignInCancelledError;
  const errorView = (
    <List searchBarAccessory={searchBarAccessory}>
      <List.EmptyView
        icon={cancelled ? Icon.Key : Icon.ExclamationMark}
        title={cancelled ? error.message : errorTitle}
        description={cancelled ? undefined : error.message}
        actions={
          <ActionPanel>
            {error instanceof PreferenceError && (
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            )}
            <Action
              title={cancelled ? "Sign in with GraphOS" : "Retry"}
              icon={cancelled ? Icon.Key : Icon.ArrowClockwise}
              onAction={() => revalidate()}
            />
          </ActionPanel>
        }
      />
    </List>
  );
  return { errorView };
}
