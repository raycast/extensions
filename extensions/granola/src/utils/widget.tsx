import { Action, Clipboard, Icon, Keyboard, launchCommand, LaunchType, showHUD, Widget } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { diagnosticReport } from "./diagnostics";
import { SignInRequired } from "./getAccessToken";
import { GranolaRequestError } from "./granolaFetch";
import { widgetAccountKey } from "./meetingData";

// Helpers shared by every Granola widget. They're plain functions returning elements, not
// components, so the widget host sees Widget.EmptyState and Action elements directly in the tree.

/** Opens one of the extension's commands, or says why it couldn't. Only call it from an action. */
export async function openCommand(name: string, context?: Record<string, string>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    // Such as when the command is disabled in Raycast's settings.
    await showFailureToast(error, { title: "Couldn't open the Granola command" });
  }
}

/**
 * Loads a widget's data through the cache. Widgets can't show toasts, so errors are returned for the
 * card to show. `data` is cleared when signed out, so a signed-out card never shows old meetings.
 */
export function useWidgetData<T, A extends unknown[]>(fetcher: (...args: A) => Promise<T>, args: A) {
  // Every run starts fresh, so reading the account once per run is enough.
  const [account] = useState(widgetAccountKey);
  // Settings go in `args`, so each combination of settings gets its own cached card. So does the
  // account: after signing in again, the card kept for the last account is never shown, even if
  // loading the new one fails. Loaders ignore the extra trailing argument.
  const { data, isLoading, error, revalidate } = useCachedPromise(fetcher, [...args, account] as unknown as A, {
    onError: () => {},
  });
  const signedOut = error instanceof SignInRequired;
  return { data: signedOut ? undefined : data, isLoading, error, signedOut, revalidate };
}

/**
 * The current time, re-rendering once each of `times` passes, such as when a meeting starts. A
 * visible widget keeps running, so the card changes on time without loading anything again.
 */
export function useBoundaryClock(times: number[]) {
  const [, setTick] = useState(0);
  const now = Date.now();
  let next: number | undefined;
  for (const time of times) if (time > now && (next === undefined || time < next)) next = time;
  useEffect(() => {
    if (next === undefined) return;
    // setTimeout can't wait longer than about 24 days.
    const timer = setTimeout(() => setTick((tick) => tick + 1), Math.min(next - Date.now() + 250, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [next]);
  return now;
}

export interface CardState {
  signedOut: boolean;
  error: Error | undefined;
  /** Whether the card has anything to show, fresh or kept from an earlier run. */
  hasContent: boolean;
  revalidate: () => void;
}

/** A short title and next step for a failed load. */
export function describeError(error: Error): { title: string; subtitle: string } {
  if (error instanceof GranolaRequestError && error.status === 429) {
    return { title: "Granola is busy", subtitle: "Too many requests. Try again in a minute" };
  }
  if (error instanceof GranolaRequestError && error.status >= 500) {
    return { title: "Granola is unavailable", subtitle: "Press Enter to try again" };
  }
  if (/could not be reached|timed out|aborted/i.test(error.message)) {
    return { title: "Can't reach Granola", subtitle: "Check your connection, then press Enter" };
  }
  return { title: "Couldn't refresh", subtitle: "Press Enter to try again" };
}

/** The card is empty because loading failed, so Enter should retry rather than open something. */
export function failedEmpty({ signedOut, error, hasContent }: CardState) {
  return !signedOut && !!error && !hasContent;
}

/**
 * The first action for an empty card: Sign In when signed out, Try Again after a failure, otherwise
 * null so the widget's own primary action comes first. Put it first in the ActionPanel.
 */
export function recoveryAction(state: CardState) {
  if (state.signedOut) {
    // Signing in waits for approval in the browser, longer than a widget action may run,
    // so it happens in Search Notes, which picks up a sign-in left unfinished.
    return <Action title="Sign in to Granola" icon={Icon.Person} onAction={() => openCommand("search-notes")} />;
  }
  if (failedEmpty(state)) return <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={state.revalidate} />;
  return null;
}

/** Refresh, plus Copy Diagnostics after a failure. Put these last. */
export function maintenanceActions(state: CardState) {
  return (
    <>
      {failedEmpty(state) ? null : (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={state.revalidate}
        />
      )}
      {state.error && !state.signedOut ? (
        <Action
          title="Copy Diagnostics"
          icon={Icon.Clipboard}
          onAction={async () => {
            await Clipboard.copy(await diagnosticReport());
            await showHUD("Copied Granola diagnostics");
          }}
        />
      ) : null}
    </>
  );
}

/** The card's empty state: signed out, failed, or genuinely nothing to show. */
export function emptyState(state: CardState, what: string, empty: Widget.EmptyState.Props) {
  if (state.signedOut) {
    return <Widget.EmptyState title="Not signed in" subtitle={`Sign in to Granola to see your ${what}`} />;
  }
  if (state.error) return <Widget.EmptyState {...describeError(state.error)} />;
  return <Widget.EmptyState {...empty} />;
}

/** Hover text for content kept after a failed refresh. */
export function staleTooltip(error: Error | undefined) {
  return error ? `Couldn't refresh: ${describeError(error).title}` : undefined;
}
