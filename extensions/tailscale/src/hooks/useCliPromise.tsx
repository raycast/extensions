import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";
import ErrorEmptyView from "../components/ErrorEmptyView";

export function useCliPromise<T>(fn: () => Promise<T>) {
  const { data, error, isLoading, revalidate } = usePromise(fn, [], { onError: () => undefined });
  const errorView = (fallbackTitle: string): ReactElement | undefined =>
    error && !data ? <ErrorEmptyView error={error} fallbackTitle={fallbackTitle} onRetry={revalidate} /> : undefined;
  return { data, isLoading, revalidate, errorView };
}
