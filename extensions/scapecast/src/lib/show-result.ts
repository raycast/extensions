// Arguments for usePromise's `mutate` that show data fetched outside the hook, without fetching again.
export function showResult<T>(data: T) {
  return [
    Promise.resolve(),
    { optimisticUpdate: () => data, rollbackOnError: false, shouldRevalidateAfter: false },
  ] as const;
}
