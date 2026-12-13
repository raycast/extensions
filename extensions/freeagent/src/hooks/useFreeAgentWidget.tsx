import { Action, Icon, LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { provider } from "../oauth";
import { FreeAgentError } from "../services/freeagent";

type Result<T> = { signedOut: true } | { signedOut: false; data: T };

/**
 * Loads a widget's data with the stored FreeAgent token. Widgets may not open the sign-in view during a run,
 * so a missing token renders a "Not connected" state whose Sign In action signs in from a user action instead.
 */
export function useFreeAgentWidget<T>(name: string, load: (token: string) => Promise<T>) {
  const {
    data: result,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    // The `[name]` argument below keeps each widget's cached card apart.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- only there to key the cache
    async (_name: string): Promise<Result<T>> => {
      const tokens = await provider.client.getTokens();
      if (!tokens?.accessToken) return { signedOut: true };
      try {
        // With stored tokens, authorize() only refreshes them when they've expired.
        return { signedOut: false, data: await load(await provider.authorize()) };
      } catch (error) {
        // A failed refresh removes the tokens and then tries to prompt, which throws in a widget run: that's signed out.
        if (!(await provider.client.getTokens())?.accessToken) return { signedOut: true };
        throw error;
      }
    },
    [name],
    // Widgets can't show toasts on their own, so the card's empty state reports the error instead.
    { onError: () => {} },
  );

  const signedOut = result?.signedOut === true || (error instanceof FreeAgentError && error.status === 401);
  // Don't keep showing the last account's figures once signed out.
  const data = result && !result.signedOut && !signedOut ? result.data : undefined;

  const connect = safeAction("Couldn't sign in to FreeAgent", async () => {
    await provider.client.removeTokens();
    await provider.authorize();
    revalidate();
  });

  return {
    data,
    isLoading,
    isStale: !!error && !!data,
    reload: revalidate,
    /** Overrides the widget's own empty state when signed out or failing. */
    emptyState: signedOut
      ? { title: "Not connected", subtitle: "Connect your FreeAgent account" }
      : error
        ? { title: "Couldn't reach FreeAgent", subtitle: "Check your connection and retry" }
        : undefined,
    /** Goes first in the card's actions, so Enter fixes the problem. */
    setupAction: signedOut ? (
      <Action title="Sign in" icon={Icon.Plug} onAction={connect} />
    ) : error ? (
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
    ) : undefined,
    /** Last in the card's actions; left out while Connect or Retry is showing. */
    reloadAction:
      signedOut || error ? undefined : <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />,
  };
}

/**
 * Wraps a widget action so a failure shows a toast instead of an unhandled rejection, which would stop the widget.
 */
export function safeAction(title: string, action: () => Promise<unknown>) {
  return async () => {
    try {
      await action();
    } catch (error) {
      await showFailureToast(error, { title });
    }
  };
}

/** Opens one of the extension's commands, such as the full list behind a widget. Only works from an action. */
export function launch(name: string) {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

export function freeAgentWebUrl(subdomain: string, path = ""): string {
  return `https://${subdomain}.freeagent.com${path}`;
}
