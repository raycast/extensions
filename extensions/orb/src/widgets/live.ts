import { usePromise } from "@raycast/utils";
import { useEffect } from "react";

// Raycast keeps a visible widget mounted, so it asks Orb again 2 s after each answer until the widget is hidden.
export function useLive<T>(load: () => Promise<T>) {
  const result = usePromise(load);
  const { isLoading, revalidate } = result;
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(revalidate, 2000);
    return () => clearTimeout(timer);
  }, [isLoading, revalidate]);
  return { ...result, isLoading: isLoading && result.data === undefined && !result.error };
}
