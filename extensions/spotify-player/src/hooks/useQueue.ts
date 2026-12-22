import { useCachedPromise } from "@raycast/utils";
import { getQueue, Queue, QueueItem } from "../api/getQueue";

export function useQueue() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => getQueue());
  // Earlier versions cached only the upcoming items, as an array. Show those until the reload finishes.
  const cached: unknown = data;
  const queueData: Queue | undefined = Array.isArray(cached) ? { queue: cached as QueueItem[] } : data;
  return { queueData, queueError: error, queueIsLoading: isLoading, queueRevalidate: revalidate };
}
