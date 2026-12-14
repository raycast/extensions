// Hook to fetch available news batches for a specific date (used by the time-travel command)

import { useFetch } from "@raycast/utils";
import type { BatchItem } from "../interfaces";
import { API_BASE_URL } from "../utils";

export function useBatchesByDate(dateString: string, language: string) {
  const { isLoading, data, error } = useFetch<{ batches: BatchItem[] }>(
    `${API_BASE_URL}/api/batches?from=${dateString}T00:00:00Z&to=${dateString}T23:59:59Z&lang=${encodeURIComponent(language)}`,
    { execute: dateString !== "" },
  );

  return { batches: data?.batches ?? [], isLoading, error: error?.message ?? null };
}
