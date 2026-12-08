import { useEffect, useState } from "react";

/**
 * Scope an async hook's `error` strictly to the `activeFetchKeyRef` that was
 * executing when the failure settled.
 *
 * Depending only on `[error, isLoading, activeFetchKeyRef]` (never `currentKey`)
 * prevents a previous key's error from being re-stamped onto a newly selected
 * key (`K1 -> K2`) before `usePromise` clears `error` or flips `isLoading`.
 */
export function useScopedError(
  currentKey: string,
  error: Error | undefined,
  isLoading: boolean,
  activeFetchKeyRef: { readonly current: string },
): Error | undefined {
  const [scopedError, setScopedError] = useState<{ key: string; error: Error } | null>(null);

  useEffect(() => {
    if (isLoading || !error) {
      setScopedError(null);
      return;
    }
    setScopedError({ key: activeFetchKeyRef.current, error });
  }, [error, isLoading, activeFetchKeyRef]);

  return !isLoading && scopedError?.key === currentKey ? scopedError.error : undefined;
}
