import { useEffect, useState } from "react";

export function useSearchAll(
  pagination: { hasMore: boolean; onLoadMore: () => void } | undefined,
  isLoading: boolean,
  error: Error | undefined,
) {
  const [searchAll, setSearchAll] = useState(false);
  const hasMore = pagination?.hasMore;
  const loadMore = pagination?.onLoadMore;
  useEffect(() => {
    if (!searchAll || isLoading) return;
    if (!hasMore || error) setSearchAll(false);
    else loadMore?.();
  }, [searchAll, isLoading, hasMore, error, loadMore]);
  return { searchAll, setSearchAll, hasMore };
}
