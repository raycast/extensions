import { type MutableRefObject, useEffect, useState } from "react";

/**
 * Race-free error scoping helper for `@raycast/utils` `usePromise`.
 * Prevents an error from a previously failed key (`K1`) from bleeding into a newly
 * selected tab/sort/feed (`K2`) during transitions or reloads.
 */
export function useScopedError(
  currentKey: string,
  error: Error | undefined,
  isLoading: boolean,
  activeFetchKeyRef: MutableRefObject<string>,
): Error | undefined {
  const [errorState, setErrorState] = useState<{ key: string; error: Error } | null>(null);

  useEffect(() => {
    if (isLoading || !error) {
      setErrorState(null);
      return;
    }
    setErrorState({ key: activeFetchKeyRef.current, error });
  }, [error, isLoading, activeFetchKeyRef]);

  return !isLoading && errorState?.key === currentKey ? errorState.error : undefined;
}
