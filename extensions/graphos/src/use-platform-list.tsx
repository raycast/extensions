import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { SignInCancelledError } from "./auth";

export function usePlatformList<T, Args extends unknown[]>(
  load: (...args: Args) => Promise<T>,
  args: Args,
  errorTitle: string,
) {
  const { data, error, isLoading, revalidate } = usePromise(load, args, {
    async onError(error) {
      if (!(error instanceof SignInCancelledError)) {
        await showFailureToast(error, { title: errorTitle });
      }
    },
  });

  if (!error || isLoading) {
    return { data, isLoading };
  }

  const cancelled = error instanceof SignInCancelledError;
  const errorView = (
    <List>
      <List.EmptyView
        icon={cancelled ? Icon.Key : Icon.ExclamationMark}
        title={cancelled ? error.message : errorTitle}
        description={cancelled ? undefined : error.message}
        actions={
          <ActionPanel>
            <Action title={cancelled ? "Sign in with GraphOS" : "Retry"} onAction={() => revalidate()} />
          </ActionPanel>
        }
      />
    </List>
  );
  return { errorView };
}
