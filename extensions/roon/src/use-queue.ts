import { useEffect, useState } from "react";
import type { useRoon } from "./use-roon";
import type { QueueItem } from "./view";

// How long Roon may take to send the queue before it counts as late.
const QUEUE_WAIT = 8000;

export function useQueue({
  roon,
  zone,
  isConnected,
}: Pick<ReturnType<typeof useRoon>, "roon" | "zone" | "isConnected">) {
  const [queue, setQueue] = useState<QueueItem[]>();
  const [isLate, setIsLate] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const zoneId = zone?.zone_id;

  useEffect(() => {
    setQueue(undefined);
    setIsLate(false);
    if (!roon || !zoneId) return;
    const timer = setTimeout(() => setIsLate(true), QUEUE_WAIT);
    const stop = roon.watchQueue(zoneId, (items) => {
      clearTimeout(timer);
      setIsLate(false);
      setQueue(items);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [isConnected, zoneId, attempt]);

  return { queue, isLate, retry: () => setAttempt((count) => count + 1) };
}
