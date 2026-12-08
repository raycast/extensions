import { type MutableRefObject, useEffect, useState } from "react";
import { getSessionVersion, subscribeSessionChanges } from "./cookies";

export interface ScopedRequestState {
  /** Error strictly belonging to `currentKey` (undefined when switching keys). */
  activeError: Error | undefined;
  /** True while `usePromise` is loading OR before `currentKey` has settled. */
  isKeyLoading: (shouldFetch: boolean) => boolean;
}

/**
 * Prevents cross-key error bleed and single-frame EmptyView flashes when switching
 * tabs, search modes, filters, or pages on `usePromise` hooks without using `onError`
 * (so Raycast's built-in Retry failure toast stays intact).
 *
 * IMPORTANT: Never include `currentKey` in the error effect dependency array so an
 * error from key A can never be attributed to key B during a transition.
 */
export function useScopedRequestState(
  currentKey: string,
  activeFetchKeyRef: MutableRefObject<string>,
  resolvedKey: string | undefined,
  error: Error | undefined,
  baseIsLoading: boolean,
): ScopedRequestState {
  const [settledKey, setSettledKey] = useState<string>("");
  const [errorState, setErrorState] = useState<{ key: string; error: Error } | null>(null);

  useEffect(() => {
    if (resolvedKey === currentKey && !baseIsLoading && !error) {
      setSettledKey(resolvedKey);
      setErrorState(null);
    }
  }, [resolvedKey, currentKey, baseIsLoading, error]);

  useEffect(() => {
    if (error && !baseIsLoading) {
      const failedKey = activeFetchKeyRef.current;
      setSettledKey(failedKey);
      setErrorState({ key: failedKey, error });
    } else if (!error) {
      setErrorState(null);
    }
  }, [error, baseIsLoading, activeFetchKeyRef]);

  const activeError = !baseIsLoading && errorState?.key === currentKey ? errorState.error : undefined;
  const hasDataForKey = resolvedKey === currentKey;

  return {
    activeError,
    isKeyLoading(shouldFetch: boolean): boolean {
      if (baseIsLoading) return true;
      if (!shouldFetch || hasDataForKey) return false;
      return settledKey !== currentKey;
    },
  };
}

/** Subscribes to session cookie updates across views so changes immediately trigger reloads. */
export function useSessionVersion(): number {
  const [version, setVersion] = useState<number>(() => getSessionVersion());

  useEffect(() => {
    return subscribeSessionChanges(() => {
      setVersion(getSessionVersion());
    });
  }, []);

  return version;
}
