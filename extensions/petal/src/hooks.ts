import { usePromise } from "@raycast/utils";
import { loadHistoryRecords } from "./history";

export function useHistoryRecords() {
  const {
    data: records,
    isLoading,
    error,
    revalidate,
  } = usePromise(async () => {
    return loadHistoryRecords();
  }, []);

  return {
    records: records ?? [],
    isLoading,
    error,
    revalidate,
  };
}
