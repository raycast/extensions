import { useCachedPromise } from '@raycast/utils';

import { describeApiError } from '../utils/errors';

/**
 * A card's data and the error it must report. A failed refresh keeps the old data, marked stale, and reports no
 * error. A 401 or 403 hides the old data: the token can no longer read it.
 */
export function useCard<A extends unknown[], T>(
  loader: (...args: A) => Promise<T>,
  args: A,
) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    loader,
    args,
    { keepPreviousData: true, onError: () => {} },
  );
  const kind = error && describeApiError(error).kind;
  const shown =
    kind === 'unauthorized' || kind === 'forbidden' ? undefined : data;
  const stale = !!error && shown !== undefined;
  return {
    data: shown,
    error: stale ? undefined : error,
    stale,
    isLoading,
    revalidate,
  };
}
