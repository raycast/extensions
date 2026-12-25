import { usePromise } from "@raycast/utils";
import { useMemo } from "react";

// A mount replay must share the first request, especially for selected text read before OAuth.
export function useInitialLoad<T>(load: () => Promise<T>) {
  const once = useMemo(() => {
    let request: Promise<T> | undefined;
    return () => (request ??= load());
  }, [load]);
  return usePromise(once, [], { failureToastOptions: { title: "Could not load ToneClone" } });
}
